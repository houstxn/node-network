const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electron', {
	listNetworks:    ()             => ipcRenderer.invoke('list-networks'),
	loadNetwork:     (filename)     => ipcRenderer.invoke('load-network', filename),
	autoSave:        (filename, data) => ipcRenderer.invoke('auto-save-network', filename, data),
	deleteNetwork:   (filename)     => ipcRenderer.invoke('delete-network', filename),
	exportFile:      (data)         => ipcRenderer.invoke('export-file', data),
	importFile:      ()             => ipcRenderer.invoke('import-file'),
});