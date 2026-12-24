# Puts a CareerOps shortcut on the desktop. It opens the last build; run npm start here after changing the code.
$shell = New-Object -ComObject WScript.Shell
$link = $shell.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) 'CareerOps.lnk'))
$link.TargetPath = Join-Path $PSScriptRoot 'node_modules\electron\dist\electron.exe'
$link.Arguments = '"' + $PSScriptRoot + '"'
$link.WorkingDirectory = $PSScriptRoot
$link.IconLocation = Join-Path $PSScriptRoot 'icon.ico'
$link.Description = 'CareerOps'
$link.Save()
Write-Output $link.FullName
