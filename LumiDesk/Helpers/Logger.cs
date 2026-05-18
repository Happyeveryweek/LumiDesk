using System.IO;

public static class Logger
{
    private static readonly string LogPath = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "LumiDesk", "logs");

    public static void LogError(Exception ex)
    {
        if (!Directory.Exists(LogPath))
            Directory.CreateDirectory(LogPath);

        var logFile = Path.Combine(LogPath, $"{DateTime.Now:yyyy-MM-dd}.log");
        var message = $"[{DateTime.Now:HH:mm:ss}] ERROR: {ex.Message}\nStack: {ex.StackTrace}";

        File.AppendAllText(logFile, message + Environment.NewLine);
    }
}