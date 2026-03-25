const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const fs = require('fs');
const path = require('path');

//require('electron-reload')(__dirname);

const SAVE_DIR = path.join(
	app.getPath('home'),
	'Library/Mobile Documents/com~apple~CloudDocs/apps/node-network/networks'
);

if (!fs.existsSync(SAVE_DIR)) {
	fs.mkdirSync(SAVE_DIR, { recursive: true });
}

function createWindow() {
	const win = new BrowserWindow({
		width: 1200,
		height: 800,
		title: 'Node Network',
		titleBarStyle: 'hiddenInset',
		webPreferences: {
			preload: __dirname + '/preload.js',
			contextIsolation: true,
			nodeIntegration: false,
		}
	});
	win.loadFile('index.html');
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
	if (process.platform !== 'darwin') app.quit();
});

ipcMain.handle('list-networks', () => {
	const files = fs.readdirSync(SAVE_DIR).filter(f => f.endsWith('.json'));
	return files.map(file => {
		const raw = fs.readFileSync(path.join(SAVE_DIR, file), 'utf8');
		const data = JSON.parse(raw);
		const stat = fs.statSync(path.join(SAVE_DIR, file));
		return {
			filename: file,
			name: data.name || file.replace('.json', ''),
			nodeCount: (data.nodes || []).length,
			edgeCount: (data.edges || []).length,
			lastModified: stat.mtime,
		};
	});
});

ipcMain.handle('load-network', (event, filename) => {
	const raw = fs.readFileSync(path.join(SAVE_DIR, filename), 'utf8');
	return raw;
});

ipcMain.handle('auto-save-network', (event, filename, data) => {
	fs.writeFileSync(path.join(SAVE_DIR, filename), data);
	return true;
});

ipcMain.handle('delete-network', (event, filename) => {
	fs.unlinkSync(path.join(SAVE_DIR, filename));
	return true;
});

ipcMain.handle('export-file', async (event, data) => {
	const { filePath } = await dialog.showSaveDialog({
		title: 'Export Network',
		defaultPath: 'network.json',
		filters: [{ name: 'JSON', extensions: ['json'] }],
	});
	if (filePath) {
		fs.writeFileSync(filePath, data);
		return true;
	}
	return false;
});

ipcMain.handle('import-file', async () => {
	const { filePaths } = await dialog.showOpenDialog({
		title: 'Import Network',
		filters: [{ name: 'JSON', extensions: ['json'] }],
		properties: ['openFile'],
	});
	if (filePaths && filePaths[0]) {
		return fs.readFileSync(filePaths[0], 'utf8');
	}
	return null;
});