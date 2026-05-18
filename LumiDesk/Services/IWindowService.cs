namespace LumiDesk.Services;

public interface IWindowService
{
    void SetTopMost(bool topMost);
    void ShowWindow();
    void HideWindow();
    void SetWidth(double width);
    void SetOpacity(double opacity);
}