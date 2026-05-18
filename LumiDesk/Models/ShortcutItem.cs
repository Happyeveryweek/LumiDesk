namespace LumiDesk.Models;

public enum ShortcutType { Application, Folder, File }

public class ShortcutItem
{
    public int Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Path { get; set; } = string.Empty;
    public ShortcutType Type { get; set; } = ShortcutType.Application;
    public string? IconPath { get; set; }
    public int SortOrder { get; set; }
    public DateTime CreatedAt { get; set; }
}
