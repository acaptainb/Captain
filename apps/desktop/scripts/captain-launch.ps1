$ErrorActionPreference = "Stop"

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$updater = Join-Path $scriptDir "captain-updater.mjs"
$installDir = Join-Path $env:LOCALAPPDATA "Captain"
$exePath = Join-Path $installDir "Captain.exe"
$icoPath = Join-Path $installDir "Captain.ico"
$logPath = Join-Path $installDir "updater.log"

$nodeCmd = Get-Command node.exe -ErrorAction SilentlyContinue
$nodeExe = if ($nodeCmd) { $nodeCmd.Source } elseif (Test-Path "$env:ProgramFiles\nodejs\node.exe") { "$env:ProgramFiles\nodejs\node.exe" } else { "node" }

# Ensure Ollama daemon is running silently in the background if installed.
Start-Process -FilePath $nodeExe -ArgumentList "`"$updater`" ensure-ollama" -WindowStyle Hidden -Wait:$false | Out-Null

# Apply any staged pending build if Captain is currently closed.
& $nodeExe $updater apply-pending | Out-Null
$statusJson = & $nodeExe $updater status
$status = $statusJson | ConvertFrom-Json

if (-not $status.installed -or -not $status.upToDate) {
  Add-Type -AssemblyName System.Windows.Forms
  Add-Type -AssemblyName System.Drawing

  $form = New-Object System.Windows.Forms.Form
  $form.Text = "Captain"
  $form.Size = New-Object System.Drawing.Size(440, 155)
  $form.StartPosition = "CenterScreen"
  $form.FormBorderStyle = "FixedDialog"
  $form.MaximizeBox = $false
  $form.MinimizeBox = $false
  $form.TopMost = $true
  $form.BackColor = [System.Drawing.Color]::FromArgb(19, 25, 38)
  $form.ForeColor = [System.Drawing.Color]::FromArgb(230, 232, 238)
  if (Test-Path $icoPath) {
    $form.Icon = New-Object System.Drawing.Icon($icoPath)
  }

  $label = New-Object System.Windows.Forms.Label
  $label.Text = "Updating Captain with your latest code changes..."
  $label.Font = New-Object System.Drawing.Font("Segoe UI", 10.5, [System.Drawing.FontStyle]::Bold)
  $label.AutoSize = $false
  $label.Size = New-Object System.Drawing.Size(396, 36)
  $label.Location = New-Object System.Drawing.Point(20, 20)
  $form.Controls.Add($label)

  $sub = New-Object System.Windows.Forms.Label
  $sub.Text = "Rebuilding desktop bundle incrementally (first launch or post-edit sync)..."
  $sub.Font = New-Object System.Drawing.Font("Segoe UI", 8.5)
  $sub.ForeColor = [System.Drawing.Color]::FromArgb(154, 161, 177)
  $sub.AutoSize = $false
  $sub.Size = New-Object System.Drawing.Size(396, 24)
  $sub.Location = New-Object System.Drawing.Point(20, 56)
  $form.Controls.Add($sub)

  $bar = New-Object System.Windows.Forms.ProgressBar
  $bar.Style = "Marquee"
  $bar.MarqueeAnimationSpeed = 28
  $bar.Size = New-Object System.Drawing.Size(386, 14)
  $bar.Location = New-Object System.Drawing.Point(20, 88)
  $form.Controls.Add($bar)

  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $nodeExe
  $psi.Arguments = "`"$updater`" build"
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  $buildProc = [System.Diagnostics.Process]::Start($psi)

  $timer = New-Object System.Windows.Forms.Timer
  $timer.Interval = 200
  $timer.Add_Tick({
    if ($buildProc.HasExited) {
      $timer.Stop()
      $form.Close()
    }
  })
  $timer.Start()
  [void]$form.ShowDialog()

  if ($buildProc.ExitCode -ne 0) {
    if (Test-Path $exePath) {
      $choice = [System.Windows.Forms.MessageBox]::Show(
        "Auto-update build hit an error (see $logPath).`n`nLaunch the previous installed version of Captain instead?",
        "Captain Auto-Update",
        [System.Windows.Forms.MessageBoxButtons]::YesNo,
        [System.Windows.Forms.MessageBoxIcon]::Warning
      )
      if ($choice -ne [System.Windows.Forms.DialogResult]::Yes) {
        exit 1
      }
    } else {
      [System.Windows.Forms.MessageBox]::Show(
        "Failed to build Captain (see $logPath).",
        "Captain",
        [System.Windows.Forms.MessageBoxButtons]::OK,
        [System.Windows.Forms.MessageBoxIcon]::Error
      )
      exit 1
    }
  }
}

# Launch the installed Windows desktop app.
if (Test-Path $exePath) {
  Start-Process -FilePath $exePath
}

# Start single-instance background file watcher so future edits auto-update cleanly.
Start-Process -FilePath $nodeExe -ArgumentList "`"$updater`" watch" -WindowStyle Hidden | Out-Null
