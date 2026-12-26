# powershell -ExecutionPolicy Bypass -File tools\autostart.ps1 [off]
# Puts a shortcut into the owner's Startup folder: TroBot starts with the computer in a small window, without the browser.
# "off" takes the shortcut away. The play account goes on by itself; the real exchange waits for the login and START.
$dir = Split-Path $PSScriptRoot -Parent
$link = Join-Path ([Environment]::GetFolderPath('Startup')) 'TroBot.lnk'
if ($args[0] -eq 'off') { if (Test-Path $link) { Remove-Item $link }; Write-Output 'TroBot autostart: off'; exit }
$node = (Get-Command node -ErrorAction Stop).Source
$s = (New-Object -ComObject WScript.Shell).CreateShortcut($link)
$s.TargetPath = $node; $s.Arguments = 'server.mjs'; $s.WorkingDirectory = $dir; $s.WindowStyle = 7; $s.Description = 'TroBot'
$s.Save()
Write-Output ('TroBot autostart: on ' + $link + ' ' + (Test-Path $link))
