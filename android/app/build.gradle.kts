import java.io.File

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

fun resolveAppVersion(): String {
    val constantsFile = File(rootDir.parentFile, "src/constants.ts")
    if (constantsFile.exists()) {
        val text = constantsFile.readText()
        val match = Regex("""APP_VERSION\s*=\s*['"]([0-9]+\.[0-9]+\.[0-9]+)['"]""").find(text)
        if (match != null) return match.groupValues[1]
    }
    return "1.1.27"
}

fun computeVersionCode(ver: String): Int {
    val parts = ver.split(".").map { it.toIntOrNull() ?: 0 }
    val major = parts.getOrElse(0) { 1 }
    val minor = parts.getOrElse(1) { 1 }
    val patch = parts.getOrElse(2) { 27 }
    return major * 10000 + minor * 100 + patch
}

val resolvedVersionName = resolveAppVersion()
val resolvedVersionCode = computeVersionCode(resolvedVersionName)

android {
    namespace = "com.artemleonidovych.networkmaster"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.artemleonidovych.networkmaster"
        minSdk = 26
        targetSdk = 35
        versionCode = resolvedVersionCode
        versionName = resolvedVersionName
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    signingConfigs {
        val ksPath = System.getenv("ANM_KEYSTORE_PATH")
        val ksPass = System.getenv("ANM_KEYSTORE_PASSWORD")
        val keyAliasEnv = System.getenv("ANM_KEY_ALIAS")
        val keyPass = System.getenv("ANM_KEY_PASSWORD")
        if (!ksPath.isNullOrBlank() && File(ksPath).exists() && !ksPass.isNullOrBlank() && !keyAliasEnv.isNullOrBlank()) {
            create("release") {
                storeFile = File(ksPath)
                storePassword = ksPass
                keyAlias = keyAliasEnv
                keyPassword = if (!keyPass.isNullOrBlank()) keyPass else ksPass
                enableV1Signing = true
                enableV2Signing = true
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            signingConfig = signingConfigs.findByName("release") ?: signingConfigs.getByName("debug")
        }
        debug {
            isMinifyEnabled = false
            applicationIdSuffix = ".debug"
            versionNameSuffix = "-debug"
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        buildConfig = true
    }

    packaging {
        jniLibs {
            useLegacyPackaging = true
        }
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("com.google.android.material:material:1.12.0")
    implementation("com.ooimi.library:tun2socks:1.0.4")
    implementation("info.guardianproject:tor-android:0.4.8.16")
}
