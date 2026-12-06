@echo off
title Conecta
echo Iniciando Conecta... no cierres esta ventana mientras lo uses.
start "" /min cmd /c "timeout /t 3 >/dev/null & start http://localhost:3000"
node --disable-warning=ExperimentalWarning demo.js
pause
