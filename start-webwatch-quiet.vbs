' Quiet Windows launcher wrapper for WebWatch.
' Invokes start-webwatch-quiet.ps1 with WindowStyle = 0 (hidden) so no terminal window flashes.

Option Explicit

Dim fso, shell, scriptDir, psScript, cmd
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
psScript = fso.BuildPath(scriptDir, "start-webwatch-quiet.ps1")

If Not fso.FileExists(psScript) Then
  shell.Popup "WebWatch launcher script not found:" & vbCrLf & psScript, 0, "WebWatch Launcher Error", 16
  WScript.Quit 1
End If

cmd = "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & psScript & """"
shell.Run cmd, 0, False
