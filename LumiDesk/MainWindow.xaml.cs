using System;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Input;
using System.Windows.Media;
using LumiDesk.Services;
using LumiDesk.ViewModels;

namespace LumiDesk;

public partial class MainWindow : Window
{
    private readonly IWindowService _windowService;
    private readonly ISettingsService _settingsService;
    private readonly MainWindowViewModel _viewModel;
    private bool _isDragInProgress;

    public MainWindow(MainWindowViewModel viewModel, IWindowService windowService, ISettingsService settingsService)
    {
        InitializeComponent();
        DataContext = viewModel;
        _viewModel = viewModel;
        _windowService = windowService;
        _settingsService = settingsService;

        SetDefaultPosition();
    }

    private void SetDefaultPosition()
    {
        var workArea = SystemParameters.WorkArea;
        Width = 360;
        Height = 650;
        Left = workArea.Right - Width - 20;
        Top = workArea.Top + (workArea.Height - Height) / 2;
    }

    private void MainWindow_OnLoaded(object sender, RoutedEventArgs e)
    {
        ApplyModernBackground();
    }

    private void ApplyModernBackground()
    {
        var osVersion = Environment.OSVersion.Version;
        if (osVersion.Major >= 10 && osVersion.Build >= 22000)
        {
        }
    }

    private void MainWindow_OnKeyDown(object sender, KeyEventArgs e)
    {
        if (e.Key == Key.Escape && !_isDragInProgress)
        {
            e.Handled = true;
        }
    }

    private void TitleBar_OnMouseLeftButtonDown(object sender, MouseButtonEventArgs e)
    {
        if (e.LeftButton == MouseButtonState.Pressed)
        {
            DragMove();
        }
    }

    private void MinimizeButton_OnClick(object sender, RoutedEventArgs e)
    {
        Hide();
    }

    private void OnWidgetResizeDragDelta(object sender, DragDeltaEventArgs e)
    {
        if (sender is not Thumb thumb || thumb.TemplatedParent is not Border border)
        {
            return;
        }

        var viewModel = border.DataContext as WidgetCardViewModel;
        if (viewModel == null || viewModel.IsLocked)
        {
            return;
        }

        var newHeight = border.ActualHeight + e.VerticalChange;
        if (newHeight >= 40 && newHeight <= 600)
        {
            viewModel.Height = newHeight;
            SaveLayout();
        }
    }

    private void WidgetBorder_OnMouseLeftButtonDown(object sender, MouseButtonEventArgs e)
    {
        if (sender is not Border border)
        {
            return;
        }

        if (border.DataContext is not WidgetCardViewModel viewModel || viewModel.IsLocked)
        {
            return;
        }

        if (IsInsideButton(e.OriginalSource as DependencyObject))
        {
            return;
        }

        _isDragInProgress = true;
        try
        {
            DragDrop.DoDragDrop(border, viewModel, DragDropEffects.Move);
        }
        finally
        {
            _isDragInProgress = false;
        }
    }

    private void WidgetBorder_OnDrop(object sender, DragEventArgs e)
    {
        if (sender is not Border targetBorder)
        {
            return;
        }

        var source = e.Data.GetData(typeof(WidgetCardViewModel)) as WidgetCardViewModel;
        var target = targetBorder.DataContext as WidgetCardViewModel;

        if (source == null || target == null || ReferenceEquals(source, target))
        {
            return;
        }

        var sourceIndex = _viewModel.WidgetCards.IndexOf(source);
        var targetIndex = _viewModel.WidgetCards.IndexOf(target);

        if (sourceIndex < 0 || targetIndex < 0 || sourceIndex == targetIndex)
        {
            return;
        }

        _viewModel.WidgetCards.Move(sourceIndex, targetIndex);
        SaveLayout();

        targetBorder.Background = (Brush)FindResource("SecondaryBackgroundBrush");
        e.Handled = true;
    }

    private void WidgetBorder_OnDragEnter(object sender, DragEventArgs e)
    {
        if (sender is Border border)
        {
            border.Background = (Brush)FindResource("AccentBrush");
        }
    }

    private void WidgetBorder_OnDragLeave(object sender, DragEventArgs e)
    {
        if (sender is Border border)
        {
            border.Background = (Brush)FindResource("SecondaryBackgroundBrush");
        }
    }

    private void WidgetScrollViewer_OnDragOver(object sender, DragEventArgs e)
    {
        if (!_isDragInProgress)
        {
            return;
        }

        var threshold = 40.0;
        var offsetDelta = 16.0;

        // WidgetScrollViewer temporarily removed for debugging
        /*
        var position = e.GetPosition(WidgetScrollViewer);
        if (position.Y < threshold)
        {
            WidgetScrollViewer.ScrollToVerticalOffset(WidgetScrollViewer.VerticalOffset - offsetDelta);
        }
        else if (position.Y > WidgetScrollViewer.ViewportHeight - threshold)
        {
            WidgetScrollViewer.ScrollToVerticalOffset(WidgetScrollViewer.VerticalOffset + offsetDelta);
        }
        */
    }

    private static bool IsInsideButton(DependencyObject? originalSource)
    {
        var current = originalSource;
        while (current != null)
        {
            if (current is Button)
            {
                return true;
            }

            current = VisualTreeHelper.GetParent(current);
        }

        return false;
    }

    protected override void OnClosing(System.ComponentModel.CancelEventArgs e)
    {
        e.Cancel = true;
        SaveLayout();
        Hide();
    }

    private void SaveLayout()
    {
        try
        {
            _viewModel.SaveWidgetLayout();
        }
        catch (Exception ex)
        {
            System.Diagnostics.Debug.WriteLine($"Failed to save widget layout: {ex.Message}");
        }
    }
}
