using LumiDesk.Models;
using LumiDesk.Helpers;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;

namespace LumiDesk.Services;

public class ShortcutService : IShortcutService
{
    private readonly IDatabaseService _databaseService;

    public ShortcutService(IDatabaseService databaseService)
    {
        _databaseService = databaseService;
    }

    public async Task<List<ShortcutItem>> GetAllShortcutsAsync()
    {
        try
        {
            return await _databaseService.QueryAsync(
                "SELECT Id, Name, Path, Type, IconPath, SortOrder, CreatedAt FROM Shortcuts ORDER BY SortOrder ASC",
                MapShortcut
            );
        }
        catch
        {
            return new List<ShortcutItem>();
        }
    }

    public async Task<ShortcutItem?> GetShortcutAsync(int id)
    {
        try
        {
            return await _databaseService.QuerySingleAsync(
                "SELECT Id, Name, Path, Type, IconPath, SortOrder, CreatedAt FROM Shortcuts WHERE Id = @p0",
                MapShortcut,
                id
            );
        }
        catch
        {
            return null;
        }
    }

    public async Task<int> CreateShortcutAsync(ShortcutItem shortcut)
    {
        try
        {
            var id = await _databaseService.QuerySingleAsync(
                "INSERT INTO Shortcuts (Name, Path, Type, IconPath, SortOrder, CreatedAt) VALUES (@p0, @p1, @p2, @p3, @p4, @p5) RETURNING Id",
                reader => reader.GetInt32(0),
                shortcut.Name,
                shortcut.Path,
                shortcut.Type.ToString(),
                shortcut.IconPath,
                shortcut.SortOrder,
                DateTime.UtcNow.ToString("o")
            );

            if (id > 0 && string.IsNullOrEmpty(shortcut.IconPath))
            {
                var iconPath = ExtractAndSaveIcon(shortcut.Path, id);
                if (!string.IsNullOrEmpty(iconPath))
                {
                    await _databaseService.ExecuteNonQueryAsync(
                        "UPDATE Shortcuts SET IconPath = @p0 WHERE Id = @p1",
                        iconPath, id
                    );
                }
            }

            return id;
        }
        catch
        {
            return 0;
        }
    }

    public async Task UpdateShortcutAsync(ShortcutItem shortcut)
    {
        try
        {
            await _databaseService.ExecuteNonQueryAsync(
                "UPDATE Shortcuts SET Name = @p0, Path = @p1, Type = @p2, IconPath = @p3, SortOrder = @p4 WHERE Id = @p5",
                shortcut.Name,
                shortcut.Path,
                shortcut.Type.ToString(),
                shortcut.IconPath,
                shortcut.SortOrder,
                shortcut.Id
            );
        }
        catch
        {
        }
    }

    public async Task DeleteShortcutAsync(int id)
    {
        try
        {
            var shortcut = await GetShortcutAsync(id);
            if (shortcut != null && !string.IsNullOrEmpty(shortcut.IconPath) && File.Exists(shortcut.IconPath))
            {
                try { File.Delete(shortcut.IconPath); } catch { }
            }

            await _databaseService.ExecuteNonQueryAsync(
                "DELETE FROM Shortcuts WHERE Id = @p0",
                id
            );
        }
        catch
        {
        }
    }

    public async Task UpdateSortOrderAsync(List<int> ids)
    {
        try
        {
            for (int i = 0; i < ids.Count; i++)
            {
                await _databaseService.ExecuteNonQueryAsync(
                    "UPDATE Shortcuts SET SortOrder = @p0 WHERE Id = @p1",
                    i, ids[i]
                );
            }
        }
        catch
        {
        }
    }

    public async Task LaunchShortcutAsync(int id)
    {
        try
        {
            var shortcut = await GetShortcutAsync(id);
            if (shortcut == null) return;

            Process.Start(new ProcessStartInfo
            {
                FileName = shortcut.Path,
                UseShellExecute = true
            });
        }
        catch
        {
        }
    }

    private string? ExtractAndSaveIcon(string path, int id)
    {
        try
        {
            if (File.Exists(path) || Directory.Exists(path))
            {
                using var icon = Icon.ExtractAssociatedIcon(path);
                if (icon != null)
                {
                    var iconFileName = $"shortcut_{id}.png";
                    var iconPath = Path.Combine(DirectoryHelper.IconsDirectory, iconFileName);
                    
                    using var bitmap = icon.ToBitmap();
                    bitmap.Save(iconPath, ImageFormat.Png);
                    return iconPath;
                }
            }
        }
        catch
        {
        }
        return null;
    }

    private static ShortcutItem MapShortcut(Microsoft.Data.Sqlite.SqliteDataReader reader)
    {
        return new ShortcutItem
        {
            Id = reader.GetInt32(0),
            Name = reader.GetString(1),
            Path = reader.GetString(2),
            Type = Enum.TryParse<ShortcutType>(reader.GetString(3), out var type) ? type : ShortcutType.Application,
            IconPath = reader.IsDBNull(4) ? null : reader.GetString(4),
            SortOrder = reader.GetInt32(5),
            CreatedAt = DateTime.Parse(reader.GetString(6))
        };
    }
}
