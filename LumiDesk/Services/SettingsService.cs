using Microsoft.Data.Sqlite;

namespace LumiDesk.Services;

public class SettingsService : ISettingsService
{
    private readonly IDatabaseService _databaseService;
    private readonly Dictionary<string, string?> _cache = new();

    public SettingsService(IDatabaseService databaseService)
    {
        _databaseService = databaseService;
    }

    public async Task InitializeAsync()
    {
        await _databaseService.InitializeAsync();
    }

    public async Task<string?> GetSettingAsync(string key)
    {
        if (_cache.TryGetValue(key, out var value))
        {
            return value;
        }

        value = await GetSettingFromDatabaseAsync(key);
        _cache[key] = value;
        return value;
    }

    public string? GetSetting(string key)
    {
        if (_cache.TryGetValue(key, out var value))
        {
            return value;
        }

        // 同步获取（用于 UI 绑定等场景）
        value = GetSettingFromDatabaseAsync(key).GetAwaiter().GetResult();
        _cache[key] = value;
        return value;
    }

    public async Task SetSettingAsync(string key, string? value)
    {
        _cache[key] = value;
        await SaveSettingToDatabaseAsync(key, value);
    }

    public void SetSetting(string key, string? value)
    {
        _cache[key] = value;
        SaveSettingToDatabaseAsync(key, value).GetAwaiter().GetResult();
    }

    public T GetSetting<T>(string key, T defaultValue)
    {
        var value = GetSetting(key);
        if (value == null) return defaultValue;
        try
        {
            return (T)Convert.ChangeType(value, typeof(T));
        }
        catch
        {
            return defaultValue;
        }
    }

    public string GetValue(string key, string defaultValue)
    {
        return GetSetting(key) ?? defaultValue;
    }

    public void SetValue(string key, string value)
    {
        SetSetting(key, value);
    }

    private async Task<string?> GetSettingFromDatabaseAsync(string key)
    {
        try
        {
            var result = await _databaseService.QuerySingleAsync(
                "SELECT Value FROM Settings WHERE Key = @p0",
                reader => reader.GetString(0),
                key
            );

            return result;
        }
        catch
        {
            return null;
        }
    }

    private async Task SaveSettingToDatabaseAsync(string key, string? value)
    {
        try
        {
            if (string.IsNullOrEmpty(value))
            {
                await _databaseService.ExecuteNonQueryAsync(
                    "DELETE FROM Settings WHERE Key = @p0",
                    key
                );
            }
            else
            {
                await _databaseService.ExecuteNonQueryAsync(
                    "INSERT OR REPLACE INTO Settings (Key, Value) VALUES (@p0, @p1)",
                    key, value
                );
            }
        }
        catch
        {
        }
    }
}
