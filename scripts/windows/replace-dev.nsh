; WithHuman installed as "WithHuman Dev" before 1.0.4, in a folder and an Apps entry of that name.
; That install goes before this one goes in, so one WithHuman is left: the app and its engine
; stopped (they hold files in its folder), the engine's PostgreSQL stopped with its own pg_ctl (it
; outlives withhuman-local), then its own uninstaller, silent. The engine's folder, the record and
; the settings stay: they are not in the install's folder, and a silent uninstall keeps app data.
Section "-ReplaceWithHumanDev"
  StrCpy $R9 "$LOCALAPPDATA\WithHuman Dev"
  IfFileExists "$R9\uninstall.exe" replace_dev_found replace_dev_done
  replace_dev_found:
  nsExec::Exec 'taskkill /F /IM withhuman-viewer.exe'
  nsExec::Exec 'taskkill /F /IM withhuman-local.exe'
  FindFirst $R7 $R8 "$APPDATA\WithHuman\engine\postgresql\*"
  replace_dev_pg:
  StrCmp $R8 "" replace_dev_pg_done
  IfFileExists "$APPDATA\WithHuman\engine\postgresql\$R8\bin\pg_ctl.exe" replace_dev_pg_stop replace_dev_pg_next
  replace_dev_pg_stop:
  nsExec::Exec '"$APPDATA\WithHuman\engine\postgresql\$R8\bin\pg_ctl.exe" stop -m fast -D "$APPDATA\WithHuman\engine\pg"'
  replace_dev_pg_next:
  FindNext $R7 $R8
  Goto replace_dev_pg
  replace_dev_pg_done:
  FindClose $R7
  ExecWait '"$R9\uninstall.exe" /S _?=$R9'
  RMDir /r "$R9"
  replace_dev_done:
SectionEnd
