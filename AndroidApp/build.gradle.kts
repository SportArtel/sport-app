plugins {
    alias(libs.plugins.android.application) apply false
    // Kotlin в AGP 9 встроен, сам плагин модулю не нужен. Строка здесь только задаёт его версию:
    // иначе AGP взял бы свою, и с ней разошёлся бы плагин Compose, у которого версия та же.
    alias(libs.plugins.kotlin.android) apply false
    alias(libs.plugins.kotlin.compose) apply false
    alias(libs.plugins.kotlin.serialization) apply false
}
