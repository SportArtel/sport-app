import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
}

/**
 * Сайт, с которым работает приложение. Для проверки на локальном сервере:
 * `./gradlew installDebug -Psportapp.siteUrl=http://10.0.2.2:3101` (10.0.2.2 — компьютер,
 * на котором запущен эмулятор).
 */
val siteUrl = providers.gradleProperty("sportapp.siteUrl").getOrElse("https://sport-app.duckdns.org")

/**
 * Релизный ключ живёт вне репозитория, в ~/.gradle/gradle.properties (см. README). Его потеря
 * означает, что новая сборка не встанет поверх старой: всем придётся удалять приложение
 * и ставить заново. Нет настроек — релиз собирается неподписанным и выкладывать его нельзя.
 */
val releaseStoreFile = providers.gradleProperty("sportapp.release.storeFile").orNull

android {
    namespace = "org.duckdns.sportapp"
    compileSdk = 37

    defaultConfig {
        applicationId = "org.duckdns.sportapp"
        minSdk = 24
        targetSdk = 36
        // Поднимается с каждой выкладкой: по нему приложение узнаёт, что вышла новая версия.
        versionCode = 3
        versionName = "1.2"

        buildConfigField("String", "SITE_URL", "\"${siteUrl.trimEnd('/')}\"")
    }

    signingConfigs {
        if (releaseStoreFile != null) {
            create("release") {
                storeFile = file(releaseStoreFile)
                storePassword = providers.gradleProperty("sportapp.release.storePassword").get()
                keyAlias = providers.gradleProperty("sportapp.release.keyAlias").get()
                keyPassword = providers.gradleProperty("sportapp.release.keyPassword").get()
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            if (releaseStoreFile != null) signingConfig = signingConfigs.getByName("release")
        }
        // Релиз как есть — R8, сжатие ресурсов, — но с отладочным ключом и правом ходить на
        // локальный сервер по http. Так проверяется, что R8 не сломал разбор ответов сервера,
        // раньше, чем это узнает телефон участника:
        // `./gradlew installStaging -Psportapp.siteUrl=http://10.0.2.2:3101`.
        create("staging") {
            initWith(getByName("release"))
            signingConfig = signingConfigs.getByName("debug")
            matchingFallbacks += listOf("release")
        }
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
        // java.time появился в Android 8, а приложение ставится с 7.0: даты недели и подходов
        // считаются через него, поэтому он подтягивается в сборку.
        isCoreLibraryDesugaringEnabled = true
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
        optIn.add("androidx.compose.material3.ExperimentalMaterial3Api")
    }
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.lifecycle.process)
    implementation(libs.androidx.navigation.compose)

    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.ui.tooling.preview)
    implementation(libs.androidx.compose.material3)
    debugImplementation(libs.androidx.compose.ui.tooling)

    // Токены — в DataStore, зашифрованные ключом из Android Keystore.
    implementation(libs.androidx.datastore.preferences)
    // Вход открывается в браузере поверх приложения.
    implementation(libs.androidx.browser)

    // Сжатие ролика кодировщиком телефона и просмотр видео подходов.
    implementation(libs.androidx.media3.transformer)
    implementation(libs.androidx.media3.effect)
    implementation(libs.androidx.media3.common)
    implementation(libs.androidx.media3.exoplayer)
    implementation(libs.androidx.media3.ui)
    // Отправка, которая переживает свёрнутое приложение и погасший экран.
    implementation(libs.androidx.work.runtime.ktx)

    implementation(libs.okhttp)
    implementation(libs.retrofit)
    implementation(libs.retrofit.kotlinx.serialization)
    implementation(libs.kotlinx.serialization.json)
    implementation(libs.kotlinx.coroutines.android)

    // Аватар и фото подходов из «Разного».
    implementation(libs.coil.compose)
    implementation(libs.coil.network.okhttp)

    coreLibraryDesugaring(libs.desugar.jdk.libs)

    testImplementation(libs.junit)
}
