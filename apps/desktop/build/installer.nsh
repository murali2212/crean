; Runs inside the NSIS installer. Installs the drive driver silently so the user never does a manual step.
!macro customInstall
  IfFileExists "$PROGRAMFILES32\WinFsp\bin\winfsp-x64.dll" winfsp_done
    ExecWait 'msiexec /i "$INSTDIR\resources\vendor\winfsp.msi" /qn INSTALLLEVEL=1000'
  winfsp_done:
!macroend
