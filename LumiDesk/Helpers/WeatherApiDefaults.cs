using System.IO;
using System.Text.Json;
using LumiDesk.Services;

namespace LumiDesk.Helpers;

/// <summary>
/// 和风天气内置默认凭据（加密存储）。用户未配置 WeatherApiKey / WeatherApiHost 时启用。
/// 凭据从本地 secrets.json 读取，该文件不纳入版本控制。
/// </summary>
internal static class WeatherApiDefaults
{
    private static readonly Lazy<SecretsFile> Secrets = new(LoadSecrets);

    public const string DefaultApiKeySettingKey = "DefaultWeatherApiKeyEnc";
    public const string DefaultApiHostSettingKey = "DefaultWeatherApiHostEnc";

    public static string GetDefaultApiKey(ISettingsService settings)
    {
        var fallback = Secrets.Value.ApiKeyEnc;
        var encrypted = settings.GetValue(DefaultApiKeySettingKey, fallback).Trim();
        if (string.IsNullOrEmpty(encrypted))
        {
            encrypted = fallback;
        }

        return TryDecrypt(encrypted);
    }

    public static string GetDefaultApiHost(ISettingsService settings)
    {
        var fallback = Secrets.Value.ApiHostEnc;
        var encrypted = settings.GetValue(DefaultApiHostSettingKey, fallback).Trim();
        if (string.IsNullOrEmpty(encrypted))
        {
            encrypted = fallback;
        }

        return QWeatherApiClient.NormalizeHost(TryDecrypt(encrypted));
    }

    private static SecretsFile LoadSecrets()
    {
        try
        {
            var path = Path.Combine(AppContext.BaseDirectory, "secrets.json");
            if (!File.Exists(path)) return new SecretsFile();
            var json = File.ReadAllText(path);
            return JsonSerializer.Deserialize<SecretsFile>(json) ?? new SecretsFile();
        }
        catch
        {
            return new SecretsFile();
        }
    }

    private static string TryDecrypt(string encrypted)
    {
        try
        {
            return ConfigSecretProtector.Decrypt(encrypted);
        }
        catch
        {
            return string.Empty;
        }
    }

    private class SecretsFile
    {
        public string ApiKeyEnc { get; set; } = "";
        public string ApiHostEnc { get; set; } = "";
    }
}
