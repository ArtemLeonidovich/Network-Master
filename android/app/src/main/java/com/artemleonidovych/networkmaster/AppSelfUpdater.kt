package com.artemleonidovych.networkmaster

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/**
 * In-app Android self-updater.
 * Downloads a newer signed APK directly from official GitHub Releases, validates package ID
 * and signing certificate match, installs in-place via PackageInstaller.Session (preserving
 * all WebView localStorage & SharedPreferences), and auto-relaunches via MY_PACKAGE_REPLACED.
 */
object AppSelfUpdater {

    const val ACTION_INSTALL_RESULT = "com.artemleonidovych.networkmaster.ACTION_APK_INSTALL_RESULT"
    const val PREFS_NAME = "anm_self_updater"
    const val KEY_AUTO_RELAUNCH = "auto_relaunch_pending"
    const val KEY_RELAUNCH_DEADLINE = "auto_relaunch_deadline"

    private const val MAX_APK_BYTES = 150L * 1024L * 1024L // 150 MB cap
    private const val MIN_APK_BYTES = 300L * 1024L // 300 KB minimum

    private val ALLOWED_HOSTS = setOf(
        "github.com",
        "api.github.com",
        "objects.githubusercontent.com",
        "release-assets.githubusercontent.com",
        "github-releases.githubusercontent.com",
        "codeload.github.com"
    )

    private val executor = Executors.newSingleThreadExecutor()
    val inProgress = AtomicBoolean(false)

    @Volatile
    var statusListener: ((JSONObject) -> Unit)? = null

    @Volatile
    var lastStatusJson: String = JSONObject().apply {
        put("stage", "idle")
        put("percent", 0)
        put("message", "")
    }.toString()

    fun canInstallPackages(context: Context): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                context.packageManager.canRequestPackageInstalls()
            } catch (_: Exception) {
                false
            }
        } else {
            true
        }
    }

    fun isAllowedUrl(urlStr: String): Boolean {
        return try {
            val u = URL(urlStr)
            if (!u.protocol.equals("https", ignoreCase = true)) return false
            val host = u.host.lowercase()
            ALLOWED_HOSTS.contains(host) || host.endsWith(".githubusercontent.com")
        } catch (_: Exception) {
            false
        }
    }

    fun emitStatus(
        stage: String,
        percent: Int = 0,
        message: String = "",
        downloadedBytes: Long = 0L,
        totalBytes: Long = 0L,
        targetVersion: String = "",
        signatureMismatch: Boolean = false
    ) {
        val obj = JSONObject().apply {
            put("stage", stage)
            put("percent", percent.coerceIn(0, 100))
            put("message", message)
            put("downloadedBytes", downloadedBytes)
            put("totalBytes", totalBytes)
            put("targetVersion", targetVersion)
            put("signatureMismatch", signatureMismatch)
        }
        lastStatusJson = obj.toString()
        statusListener?.invoke(obj)
    }

    fun startUpdate(context: Context, apkUrl: String, targetVersion: String) {
        val appCtx = context.applicationContext
        val cleanUrl = apkUrl.trim()
        if (!isAllowedUrl(cleanUrl)) {
            emitStatus("error", 0, "Недопустиме джерело оновлення (дозволено лише офіційний GitHub Release).", targetVersion = targetVersion)
            return
        }
        if (!inProgress.compareAndSet(false, true)) {
            return
        }

        executor.execute {
            try {
                emitStatus("downloading", 2, "Підключення до сервера оновлень…", targetVersion = targetVersion)
                val updatesDir = File(appCtx.cacheDir, "updates").apply { mkdirs() }
                // Clean old cached APKs first
                updatesDir.listFiles()?.forEach { f ->
                    if (f.name.endsWith(".apk")) {
                        try { f.delete() } catch (_: Exception) {}
                    }
                }
                val safeVersion = targetVersion.replace(Regex("[^0-9A-Za-z._-]"), "_")
                val apkFile = File(updatesDir, "anm_update_${safeVersion}.apk")

                downloadApkWithRedirects(cleanUrl, apkFile, targetVersion)

                emitStatus("verifying", 100, "Перевірка цілісності та підпису APK…", apkFile.length(), apkFile.length(), targetVersion)

                if (apkFile.length() < MIN_APK_BYTES) {
                    throw IllegalStateException("Завантажений файл пошкоджено або замалий (${apkFile.length()} B).")
                }
                if (!hasZipMagic(apkFile)) {
                    throw IllegalStateException("Завантажений файл не є коректним APK-архівом.")
                }

                // Verify packageName & signing certificate compatibility before overwriting
                val archiveInfo = readArchivePackageInfo(appCtx, apkFile)
                    ?: throw IllegalStateException("Android не зміг прочитати метадані завантаженого APK.")

                if (archiveInfo.packageName != appCtx.packageName) {
                    throw IllegalStateException("Невідповідність ідентифікатора пакету: ${archiveInfo.packageName}")
                }

                val installedCerts = extractCertFingerprints(readInstalledPackageInfo(appCtx))
                val archiveCerts = extractCertFingerprints(archiveInfo)
                if (installedCerts.isNotEmpty() && archiveCerts.isNotEmpty() && installedCerts != archiveCerts) {
                    inProgress.set(false)
                    emitStatus(
                        stage = "error",
                        percent = 100,
                        message = "Поточна версія була підписана тимчасовим ключем іншої збірки. Android не дозволяє перезаписати її напряму — встановіть цей APK один раз вручну, після чого всі наступні оновлення відбуватимуться автоматично зі збереженням налаштувань.",
                        downloadedBytes = apkFile.length(),
                        totalBytes = apkFile.length(),
                        targetVersion = targetVersion,
                        signatureMismatch = true
                    )
                    return@execute
                }

                // Mark auto-relaunch flag so AppUpdateReceiver reopens MainActivity cleanly after replacement
                appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
                    .putBoolean(KEY_AUTO_RELAUNCH, true)
                    .putLong(KEY_RELAUNCH_DEADLINE, System.currentTimeMillis() + 5 * 60_000L)
                    .apply()

                emitStatus("installing", 100, "Встановлення оновлення v$targetVersion (налаштування збережуться)…", apkFile.length(), apkFile.length(), targetVersion)

                try {
                    installViaPackageInstaller(appCtx, apkFile)
                } catch (_: Exception) {
                    // Fallback to FileProvider ACTION_VIEW if PackageInstaller throws on OEM ROM
                    launchFileProviderInstall(appCtx, apkFile)
                }
            } catch (e: Exception) {
                clearAutoRelaunch(appCtx)
                inProgress.set(false)
                emitStatus(
                    stage = "error",
                    percent = 0,
                    message = e.message ?: "Помилка під час завантаження оновлення.",
                    targetVersion = targetVersion
                )
            }
        }
    }

    private fun downloadApkWithRedirects(initialUrl: String, outFile: File, targetVersion: String) {
        var currentUrl = initialUrl
        var redirects = 0
        var conn: HttpURLConnection? = null

        while (redirects < 6) {
            if (!isAllowedUrl(currentUrl)) {
                throw IllegalStateException("Перенаправлення на недовірений домен заблоковано.")
            }
            conn = (URL(currentUrl).openConnection() as HttpURLConnection).apply {
                instanceFollowRedirects = false
                requestMethod = "GET"
                connectTimeout = 15000
                readTimeout = 30000
                setRequestProperty("User-Agent", "AdvancedNetworkMasterAndroid/${BuildConfig.VERSION_NAME}")
                setRequestProperty("Accept", "application/vnd.android.package-archive, application/octet-stream, */*")
            }
            val code = conn.responseCode
            if (code in 301..308) {
                val loc = conn.getHeaderField("Location")?.trim()
                conn.disconnect()
                if (loc.isNullOrEmpty()) throw IllegalStateException("Порожнє перенаправлення (HTTP $code)")
                currentUrl = URL(URL(currentUrl), loc).toString()
                redirects++
                continue
            }
            if (code !in 200..299) {
                conn.disconnect()
                throw IllegalStateException("Сервер оновлень повернув HTTP $code.")
            }
            break
        }

        val activeConn = conn ?: throw IllegalStateException("Не вдалося підключитись до GitHub Releases.")
        try {
            val totalBytes = activeConn.contentLengthLong.coerceAtLeast(0L)
            if (totalBytes > MAX_APK_BYTES) {
                throw IllegalStateException("Розмір APK перевищує ліміт безпеки.")
            }
            var downloaded = 0L
            var lastEmit = 0L
            val buf = ByteArray(32768)
            activeConn.inputStream.use { inp ->
                FileOutputStream(outFile).use { out ->
                    while (true) {
                        val n = inp.read(buf)
                        if (n <= 0) break
                        downloaded += n
                        if (downloaded > MAX_APK_BYTES) {
                            throw IllegalStateException("Перевищено допустимий розмір файлу оновлення.")
                        }
                        out.write(buf, 0, n)
                        val now = System.currentTimeMillis()
                        if (now - lastEmit >= 160L) {
                            lastEmit = now
                            val pct = if (totalBytes > 0L) {
                                ((downloaded * 100L) / totalBytes).toInt().coerceIn(1, 99)
                            } else {
                                45
                            }
                            emitStatus(
                                stage = "downloading",
                                percent = pct,
                                message = "Завантаження v$targetVersion… $pct%",
                                downloadedBytes = downloaded,
                                totalBytes = totalBytes,
                                targetVersion = targetVersion
                            )
                        }
                    }
                    out.flush()
                }
            }
        } finally {
            activeConn.disconnect()
        }
    }

    private fun installViaPackageInstaller(context: Context, apkFile: File) {
        val installer = context.packageManager.packageInstaller
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
            setAppPackageName(context.packageName)
            setSize(apkFile.length())
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                setInstallReason(PackageManager.INSTALL_REASON_USER)
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
            }
        }

        val sessionId = installer.createSession(params)
        installer.openSession(sessionId).use { session ->
            FileInputStream(apkFile).use { inp ->
                session.openWrite("anm_update.apk", 0L, apkFile.length()).use { out ->
                    val buf = ByteArray(65536)
                    while (true) {
                        val n = inp.read(buf)
                        if (n <= 0) break
                        out.write(buf, 0, n)
                    }
                    session.fsync(out)
                }
            }

            val callbackIntent = Intent(context, UpdateInstallReceiver::class.java).apply {
                action = ACTION_INSTALL_RESULT
            }
            val piFlags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE
            } else {
                PendingIntent.FLAG_UPDATE_CURRENT
            }
            val pi = PendingIntent.getBroadcast(context, sessionId, callbackIntent, piFlags)
            session.commit(pi.intentSender)
        }
    }

    fun launchFileProviderInstall(context: Context, apkFile: File) {
        val uri: Uri = FileProvider.getUriForFile(
            context,
            "${context.packageName}.fileprovider",
            apkFile
        )
        val intent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        context.startActivity(intent)
        inProgress.set(false)
    }

    fun openCachedApkIfPresent(context: Context): Boolean {
        val updatesDir = File(context.applicationContext.cacheDir, "updates")
        val apk = updatesDir.listFiles()?.firstOrNull { it.name.endsWith(".apk") && it.length() > MIN_APK_BYTES }
            ?: return false
        return try {
            launchFileProviderInstall(context.applicationContext, apk)
            true
        } catch (_: Exception) {
            false
        }
    }

    fun clearCachedApks(context: Context) {
        try {
            val updatesDir = File(context.applicationContext.cacheDir, "updates")
            updatesDir.listFiles()?.forEach { f ->
                if (f.name.endsWith(".apk")) f.delete()
            }
        } catch (_: Exception) {
        }
    }

    fun clearAutoRelaunch(context: Context) {
        try {
            context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
                .remove(KEY_AUTO_RELAUNCH)
                .remove(KEY_RELAUNCH_DEADLINE)
                .apply()
        } catch (_: Exception) {
        }
    }

    private fun hasZipMagic(file: File): Boolean {
        return try {
            FileInputStream(file).use { fis ->
                val magic = ByteArray(4)
                fis.read(magic) == 4 &&
                    magic[0] == 0x50.toByte() &&
                    magic[1] == 0x4B.toByte() &&
                    magic[2] == 0x03.toByte() &&
                    magic[3] == 0x04.toByte()
            }
        } catch (_: Exception) {
            false
        }
    }

    @Suppress("DEPRECATION")
    private fun readArchivePackageInfo(context: Context, apkFile: File): PackageInfo? {
        return try {
            val pm = context.packageManager
            val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                PackageManager.GET_SIGNING_CERTIFICATES
            } else {
                PackageManager.GET_SIGNATURES
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getPackageArchiveInfo(apkFile.absolutePath, PackageManager.PackageInfoFlags.of(flags.toLong()))
            } else {
                pm.getPackageArchiveInfo(apkFile.absolutePath, flags)
            }
        } catch (_: Exception) {
            null
        }
    }

    @Suppress("DEPRECATION")
    private fun readInstalledPackageInfo(context: Context): PackageInfo? {
        return try {
            val pm = context.packageManager
            val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                PackageManager.GET_SIGNING_CERTIFICATES
            } else {
                PackageManager.GET_SIGNATURES
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getPackageInfo(context.packageName, PackageManager.PackageInfoFlags.of(flags.toLong()))
            } else {
                pm.getPackageInfo(context.packageName, flags)
            }
        } catch (_: Exception) {
            null
        }
    }

    @Suppress("DEPRECATION")
    private fun extractCertFingerprints(info: PackageInfo?): Set<String> {
        if (info == null) return emptySet()
        val sigs = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            val si = info.signingInfo
            if (si == null) emptyArray()
            else if (si.hasMultipleSigners()) si.apkContentsSigners ?: emptyArray()
            else si.signingCertificateHistory ?: emptyArray()
        } else {
            info.signatures ?: emptyArray()
        }
        val md = MessageDigest.getInstance("SHA-256")
        return sigs.map { sig ->
            md.digest(sig.toByteArray()).joinToString("") { b -> "%02x".format(b) }
        }.toSet()
    }
}

/**
 * Receives Android PackageInstaller session commit callbacks and launches user confirmation
 * or reports completion/error back to WebView.
 */
class UpdateInstallReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != AppSelfUpdater.ACTION_INSTALL_RESULT) return
        val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)
        val statusMsg = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE).orEmpty()

        when (status) {
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                val confirmIntent: Intent? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java)
                } else {
                    @Suppress("DEPRECATION")
                    intent.getParcelableExtra(Intent.EXTRA_INTENT)
                }
                if (confirmIntent != null) {
                    confirmIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    try {
                        context.startActivity(confirmIntent)
                        AppSelfUpdater.emitStatus("installing", 100, "Підтвердіть оновлення в системному вікні Android…")
                    } catch (e: Exception) {
                        AppSelfUpdater.inProgress.set(false)
                        AppSelfUpdater.emitStatus("error", 0, "Не вдалося відкрити вікно інсталятора: ${e.message}")
                    }
                } else {
                    AppSelfUpdater.inProgress.set(false)
                    AppSelfUpdater.emitStatus("error", 0, "Android не повернув інсталятор оновлення.")
                }
            }
            PackageInstaller.STATUS_SUCCESS -> {
                AppSelfUpdater.inProgress.set(false)
                AppSelfUpdater.clearCachedApks(context)
                AppSelfUpdater.emitStatus("installed", 100, "Оновлення успішно встановлено! Перезапуск…")
            }
            PackageInstaller.STATUS_FAILURE_ABORTED -> {
                AppSelfUpdater.inProgress.set(false)
                AppSelfUpdater.clearAutoRelaunch(context)
                AppSelfUpdater.emitStatus("error", 0, "Оновлення скасовано користувачем.")
            }
            PackageInstaller.STATUS_FAILURE_CONFLICT -> {
                AppSelfUpdater.inProgress.set(false)
                AppSelfUpdater.clearAutoRelaunch(context)
                AppSelfUpdater.emitStatus(
                    stage = "error",
                    percent = 100,
                    message = "Конфлікт підпису APK: встановіть нову версію один раз вручну, надалі оновлення проходитимуть автоматично.",
                    signatureMismatch = true
                )
            }
            PackageInstaller.STATUS_FAILURE_STORAGE -> {
                AppSelfUpdater.inProgress.set(false)
                AppSelfUpdater.clearAutoRelaunch(context)
                AppSelfUpdater.emitStatus("error", 0, "Недостатньо вільної пам'яті на пристрої для встановлення оновлення.")
            }
            else -> {
                AppSelfUpdater.inProgress.set(false)
                AppSelfUpdater.clearAutoRelaunch(context)
                AppSelfUpdater.emitStatus("error", 0, "Помилка встановлення оновлення ($status): $statusMsg")
            }
        }
    }
}

/**
 * Automatically invoked by Android immediately after this app finishes replacing itself with a newer APK.
 * Cleans temporary files and relaunches MainActivity while keeping 100% of settings intact.
 */
class AppUpdateReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_MY_PACKAGE_REPLACED) return
        AppSelfUpdater.clearCachedApks(context)
        val prefs = context.applicationContext.getSharedPreferences(AppSelfUpdater.PREFS_NAME, Context.MODE_PRIVATE)
        val shouldRelaunch = prefs.getBoolean(AppSelfUpdater.KEY_AUTO_RELAUNCH, false)
        val deadline = prefs.getLong(AppSelfUpdater.KEY_RELAUNCH_DEADLINE, 0L)
        AppSelfUpdater.clearAutoRelaunch(context)

        if (shouldRelaunch && System.currentTimeMillis() <= deadline) {
            try {
                val launch = Intent(context, MainActivity::class.java).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                }
                context.startActivity(launch)
            } catch (_: Exception) {
            }
        }
    }
}
