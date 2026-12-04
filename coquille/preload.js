// Pont minimal entre la page de Gaston et l'app Mac.
'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('gastonApp', {
  onParler: (cb) => ipcRenderer.on('parler', () => cb()),
  installerMaj: () => ipcRenderer.invoke('maj:choisir'),
  installerMajFichier: (file) => ipcRenderer.invoke('maj:fichier', webUtils.getPathForFile(file)),
  reglages: () => ipcRenderer.invoke('reglages'),
  reglerLogin: (v) => ipcRenderer.invoke('reglages:login', Boolean(v)),
  reglerDessus: (v) => ipcRenderer.invoke('reglages:dessus', Boolean(v)),
  demanderMicro: () => ipcRenderer.invoke('micro'),
});
