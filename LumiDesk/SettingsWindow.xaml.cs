using System;
using System.Collections.Generic;
using System.Windows;
using System.Windows.Input;
using LumiDesk.ViewModels;

namespace LumiDesk;

public partial class SettingsWindow : Window
{
    private readonly SettingsViewModel _viewModel;
    private readonly EventHandler _requestCloseHandler;

    public SettingsWindow(SettingsViewModel viewModel)
    {
        InitializeComponent();
        DataContext = viewModel;
        _viewModel = viewModel;
        _requestCloseHandler = (s, e) => Close();

        SetDefaultPosition();

        _viewModel.RequestClose += _requestCloseHandler;
    }

    private void SetDefaultPosition()
    {
        var owner = Owner ?? System.Windows.Application.Current.MainWindow;
        if (owner != null)
        {
            Left = owner.Left + (owner.Width - Width) / 2;
            Top = owner.Top + (owner.Height - Height) / 2;
        }
        else
        {
            var workArea = SystemParameters.WorkArea;
            Left = workArea.Left + (workArea.Width - Width) / 2;
            Top = workArea.Top + (workArea.Height - Height) / 2;
        }
    }

    private void TitleBar_OnMouseLeftButtonDown(object sender, MouseButtonEventArgs e)
    {
        if (e.LeftButton == MouseButtonState.Pressed)
        {
            DragMove();
        }
    }

    private void CloseButton_OnClick(object sender, RoutedEventArgs e)
    {
        _viewModel.CancelCommand.Execute(null);
    }

    private void SettingsWindow_OnClosed(object sender, EventArgs e)
    {
        _viewModel.RequestClose -= _requestCloseHandler;
    }

    private void SettingsWindow_OnKeyDown(object sender, KeyEventArgs e)
    {
        if (_viewModel.IsRecordingHotkey)
        {
            e.Handled = true;

            var hotkeyString = BuildHotkeyString(e);
            if (!string.IsNullOrEmpty(hotkeyString))
            {
                _viewModel.RecordHotkey(hotkeyString);
            }
        }
        else if (e.Key == Key.Escape)
        {
            _viewModel.CancelCommand.Execute(null);
        }
    }

    private void HotkeyDisplay_OnMouseLeftButtonDown(object sender, MouseButtonEventArgs e)
    {
        _viewModel.StartRecordHotkeyCommand.Execute(null);
        e.Handled = true;
    }

    private string BuildHotkeyString(KeyEventArgs e)
    {
        var modifiers = new List<string>();

        if (Keyboard.Modifiers.HasFlag(ModifierKeys.Control))
            modifiers.Add("Ctrl");
        if (Keyboard.Modifiers.HasFlag(ModifierKeys.Alt))
            modifiers.Add("Alt");
        if (Keyboard.Modifiers.HasFlag(ModifierKeys.Shift))
            modifiers.Add("Shift");

        if (modifiers.Count == 0)
            return string.Empty;

        var key = e.Key;
        if (key == Key.LeftCtrl || key == Key.RightCtrl ||
            key == Key.LeftAlt || key == Key.RightAlt ||
            key == Key.LeftShift || key == Key.RightShift ||
            key == Key.LWin || key == Key.RWin)
        {
            return string.Empty;
        }

        var keyString = key.ToString();
        if (key == Key.Space)
            keyString = "Space";
        else if (key >= Key.D0 && key <= Key.D9)
            keyString = key.ToString().Substring(1);
        else if (key >= Key.NumPad0 && key <= Key.NumPad9)
            keyString = "NumPad" + key.ToString().Substring(6);

        return string.Join("+", modifiers) + "+" + keyString;
    }

    protected override void OnClosing(System.ComponentModel.CancelEventArgs e)
    {
        base.OnClosing(e);
    }
}
