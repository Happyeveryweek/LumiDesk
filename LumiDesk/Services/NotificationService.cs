using System.Windows;

namespace LumiDesk.Services;

public class NotificationService : INotificationService
{
    public void ShowInfoMessage(string message)
    {
        MessageBox.Show(message, "提示", MessageBoxButton.OK, MessageBoxImage.Information);
    }

    public void ShowWarningMessage(string message)
    {
        MessageBox.Show(message, "警告", MessageBoxButton.OK, MessageBoxImage.Warning);
    }

    public void ShowErrorMessage(string message)
    {
        MessageBox.Show(message, "错误", MessageBoxButton.OK, MessageBoxImage.Error);
    }

    public void ShowSuccessMessage(string message)
    {
        MessageBox.Show(message, "成功", MessageBoxButton.OK, MessageBoxImage.Information);
    }

    public bool ShowConfirmDialog(string message, string title = "确认")
    {
        return MessageBox.Show(message, title, MessageBoxButton.YesNo, MessageBoxImage.Question) == MessageBoxResult.Yes;
    }
}