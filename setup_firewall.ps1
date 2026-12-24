# MealLink LAN Firewall Helper (Windows)
# Run in PowerShell **as Administrator** to allow other devices on your PRIVATE Wi-Fi/LAN
# to reach MealLink on TCP port 8000. Port 3306 (MySQL) is NEVER opened.
#
# Usage:
#   .\setup_firewall.ps1          # Adds inbound rule for TCP 8000 (Private networks only)
#   .\setup_firewall.ps1 -Remove  # Removes the rule

param(
    [switch]$Remove,
    [int]$Port = 8000
)

$RuleName = "MealLink LAN (TCP $Port)"

$isAdmin = ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator
)
if (-not $isAdmin) {
    Write-Error "Please run PowerShell as Administrator to modify Windows Firewall rules."
    exit 1
}

if ($Remove) {
    Remove-NetFirewallRule -DisplayName $RuleName -ErrorAction SilentlyContinue
    Write-Host "Removed firewall rule: $RuleName"
    exit 0
}

Remove-NetFirewallRule -DisplayName $RuleName -ErrorAction SilentlyContinue
New-NetFirewallRule `
    -DisplayName $RuleName `
    -Direction Inbound `
    -Action Allow `
    -Protocol TCP `
    -LocalPort $Port `
    -Profile Private | Out-Null

Write-Host "Added Windows Firewall rule: $RuleName (Private profile ONLY)."
Write-Host "MySQL port 3306 remains completely closed / private."
