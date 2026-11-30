; Arcforge branded NSIS installer customization
!macro customHeader
  !define MUI_WELCOMEPAGE_TITLE "Добро пожаловать в Arcforge"
  !define MUI_WELCOMEPAGE_TEXT "Установите Arcforge — браузер для быстрого и удобного интернета.$\r$\n$\r$\nНажмите «Далее», чтобы выбрать папку установки и продолжить."
  !define MUI_FINISHPAGE_TITLE "Arcforge готов к работе"
  !define MUI_FINISHPAGE_TEXT "Установка завершена. Запустите Arcforge и настройте браузер под себя."
  BrandingText "Arcforge Browser"
!macroend

!macro customWelcomePage
  !insertmacro MUI_PAGE_WELCOME
!macroend
