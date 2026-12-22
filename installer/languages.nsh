; Папка languages: обновление сохраняет в ней файлы пользователя, удаление программы
; стирает её целиком (стандартный деинсталлятор удаляет всю папку программы).
;
; Перед установкой новой версии запускается деинсталлятор старой, и он удаляет папку
; программы. Поэтому установщик заранее копирует languages, а в конце возвращает файлы.

!macro backupLanguages ROOT_KEY
  ReadRegStr $R0 ${ROOT_KEY} "${INSTALL_REGISTRY_KEY}" InstallLocation
  ${if} $R0 != ""
  ${andIf} ${FileExists} "$R0\languages\*.*"
    CreateDirectory "$PLUGINSDIR\user-languages"
    CopyFiles /SILENT "$R0\languages\*.*" "$PLUGINSDIR\user-languages"
  ${endIf}
!macroend

!macro customInit
  Push $R0
  InitPluginsDir
  !insertmacro backupLanguages HKLM
  !insertmacro backupLanguages HKCU
  ClearErrors
  Pop $R0
!macroend

!macro customInstall
  Push $R0
  Push $R1
  Push $R2
  CreateDirectory "$INSTDIR\languages"
  FindFirst $R0 $R1 "$PLUGINSDIR\user-languages\*.*"
  ${doWhile} $R1 != ""
    ${if} $R1 != "."
    ${andIf} $R1 != ".."
      ${if} ${FileExists} "$PLUGINSDIR\user-languages\$R1\*.*"
        CopyFiles /SILENT "$PLUGINSDIR\user-languages\$R1" "$INSTDIR\languages"
      ${elseIf} ${FileExists} "$INSTDIR\languages\$R1"
        ; Такой файл есть в новой версии (ru.txt, en.txt): прежний остаётся рядом как _old_…
        StrCpy $R2 $R1 5
        ${if} $R2 != "_old_"
          CopyFiles /SILENT "$PLUGINSDIR\user-languages\$R1" "$INSTDIR\languages\_old_$R1"
        ${endIf}
      ${else}
        CopyFiles /SILENT "$PLUGINSDIR\user-languages\$R1" "$INSTDIR\languages\$R1"
      ${endIf}
    ${endIf}
    FindNext $R0 $R1
  ${loop}
  FindClose $R0
  ClearErrors
  Pop $R2
  Pop $R1
  Pop $R0
!macroend

; Деинсталлятор работает из папки программы, и Windows не даёт удалить её саму:
; без этой строки после удаления остаётся пустая папка.
!macro customUnInstall
  SetOutPath $TEMP
!macroend
