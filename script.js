const { forceSimulation, forceLink, forceManyBody, forceCenter, forceCollide, forceX, forceY } = d3;

const EDGE_TYPES = {
	friends: {
		label: 'Friends', rgb: '124, 111, 255',
		sub: [
			{ key: 'friends',       label: 'Friend',       rgb: '124, 111, 255' },
			{ key: 'close_friends', label: 'Close friend', rgb: '160, 140, 255' },
			{ key: 'best_friends',  label: 'Best friend',  rgb: '190, 175, 255' },
		]
	},
	family: {
		label: 'Family', rgb: '255, 160, 80',
		sub: [
			{ key: 'family',   label: 'Family',   rgb: '255, 160, 80'  },
			{ key: 'parent',   label: 'Parent',   rgb: '255, 180, 100' },
			{ key: 'sibling',  label: 'Sibling',  rgb: '255, 200, 120' },
			{ key: 'cousin',   label: 'Cousin',   rgb: '230, 150, 70'  },
			{ key: 'partner',  label: 'Partner',  rgb: '255, 130, 60'  },
		]
	},
	colleague: {
		label: 'Colleague', rgb: '80, 180, 255',
		sub: [
			{ key: 'colleague',  label: 'Colleague',  rgb: '80, 180, 255'  },
			{ key: 'manager',    label: 'Manager',    rgb: '100, 200, 255' },
			{ key: 'classmate',  label: 'Classmate',  rgb: '60, 160, 230'  },
		]
	},
	romantic: {
		label: 'Romantic', rgb: '255, 100, 160',
		sub: [
			{ key: 'romantic', label: 'Romantic', rgb: '255, 100, 160' },
			{ key: 'dating',   label: 'Dating',   rgb: '255, 130, 180' },
			{ key: 'ex',       label: 'Ex',       rgb: '200, 80, 130'  },
		]
	},
	mentor: {
		label: 'Mentor', rgb: '100, 220, 180',
		sub: [
			{ key: 'mentor',   label: 'Mentor',   rgb: '100, 220, 180' },
			{ key: 'mentee',   label: 'Mentee',   rgb: '130, 240, 200' },
			{ key: 'inspired', label: 'Inspired', rgb: '80, 200, 160'  },
		]
	},
	rival: {
		label: 'Rival', rgb: '255, 80, 80',
		sub: [
			{ key: 'rival',   label: 'Rival',   rgb: '255, 80,  80' },
			{ key: 'enemy',   label: 'Enemy',   rgb: '220, 50,  50' },
			{ key: 'tension', label: 'Tension', rgb: '255, 120, 80' },
		]
	},
	acquaintance: {
		label: 'Acquaintance', rgb: '150, 150, 170',
		sub: [
			{ key: 'acquaintance', label: 'Acquaintance', rgb: '150, 150, 170' },
			{ key: 'neighbour',    label: 'Neighbour',    rgb: '130, 130, 150' },
			{ key: 'online',       label: 'Online only',  rgb: '170, 170, 190' },
		]
	},
};

const STRENGTH_LABELS = {
	'-2': 'Broken', '-1': 'Negative',
	'1': 'Weak', '2': 'Casual', '3': 'Moderate', '4': 'Strong', '5': 'Deep',
};

const SHAPES = ['circle', 'square', 'diamond', 'hexagon'];

const NETWORK_PRESETS = {
	none:     { label: 'Open',     edgeOrder: null },
	friends:  { label: 'Friends',  edgeOrder: ['friends','acquaintance','mentor','rival','colleague','family','romantic'] },
	family:   { label: 'Family',   edgeOrder: ['family','romantic','friends','acquaintance','mentor','colleague','rival'] },
	work:     { label: 'Work',     edgeOrder: ['colleague','mentor','acquaintance','friends','rival','family','romantic'] },
	romantic: { label: 'Romantic', edgeOrder: ['romantic','friends','family','acquaintance','mentor','rival','colleague'] },
};

function getEdgeRGB(edge) {
	for (const cat of Object.values(EDGE_TYPES))
		for (const sub of cat.sub)
			if (sub.key === edge.type) return sub.rgb;
	return '124, 111, 255';
}

function getEdgeCategoryForType(typeKey) {
	for (const [catKey, cat] of Object.entries(EDGE_TYPES))
		for (const sub of cat.sub)
			if (sub.key === typeKey) return catKey;
	return 'friends';
}

function capitalize(str) {
	if (!str) return '';
	return str.charAt(0).toUpperCase() + str.slice(1);
}

let currentNetwork = null;
let autoSaveTimer = null;

let tabs = [{ id: 'home', type: 'home', name: 'Home' }];
let activeTabId = 'home';

let nodes = [];
let edges = [];
let particles = [];
let dragging = null;
let pendingClick = null;
let throwVX = 0;
let throwVY = 0;
let hoverTarget = null;
let preExistingEdges = [];
let selectedNode = null;
let mouseDownX = 0;
let mouseDownY = 0;

let selectedNodes = new Set();
let isBoxSelecting = false;
let boxSelectStart = null;
let boxSelectCurrent = null;
let isMultiDragging = false;
let multiDragOffsets = [];

let pendingNetworkName = '';

let searchQuery = '';
let transform = { x: 0, y: 0, k: 1 };
let isPanning = false;
let panStartX = 0, panStartY = 0, panStartTX = 0, panStartTY = 0;
let prevHoverTarget = null;
let hoveredEdge = null;

let canvasRect = { left: 0, top: 0 }; // updated in resizeCanvas()
let dotCanvas = null;                  // offscreen dot grid, rebuilt on resize

let constellationMode = false;
let constellationStars = [];
let rigidMode = false;
let introAnimId = null;

const canvas = document.getElementById('graph');
const ctx = canvas.getContext('2d');

function rebuildDotGrid() {
	const w = canvas.width, h = canvas.height;
	if (!w || !h) { dotCanvas = null; return; }
	if (!dotCanvas) dotCanvas = document.createElement('canvas');
	dotCanvas.width = w;
	dotCanvas.height = h;
	const dctx = dotCanvas.getContext('2d');
	dctx.fillStyle = '#1a1a1f';
	for (let x = 0; x < w; x += 40)
		for (let y = 0; y < h; y += 40) {
			dctx.beginPath();
			dctx.arc(x, y, 1, 0, Math.PI * 2);
			dctx.fill();
		}
}

function generateConstellationStars() {
	constellationStars = [];
	for (let i = 0; i < 220; i++) {
		constellationStars.push({
			x: Math.random() * canvas.width,
			y: Math.random() * canvas.height,
			r: 0.3 + Math.random() * 1.4,
			alpha: 0.15 + Math.random() * 0.85,
		});
	}
}

function clearSearch() {
	searchQuery = '';
	const si = document.getElementById('search-input');
	const sc = document.getElementById('search-clear');
	if (si) si.value = '';
	if (sc) sc.style.display = 'none';
	draw();
}

function applyZoom(factor, pivotX, pivotY) {
	const newK = Math.max(0.2, Math.min(4.0, transform.k * factor));
	const f = newK / transform.k;
	transform.x = pivotX - (pivotX - transform.x) * f;
	transform.y = pivotY - (pivotY - transform.y) * f;
	transform.k = newK;
	draw();
}

function recentreView() {
	if (!nodes.length) return;
	let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
	for (const n of nodes) {
		if (n.x < minX) minX = n.x;
		if (n.x > maxX) maxX = n.x;
		if (n.y < minY) minY = n.y;
		if (n.y > maxY) maxY = n.y;
	}
	const pad = 80;
	const bw = maxX - minX + pad * 2;
	const bh = maxY - minY + pad * 2;
	const targetK = Math.max(0.2, Math.min(4.0, Math.min(canvas.width / bw, canvas.height / bh)));
	const midX = (minX + maxX) / 2;
	const midY = (minY + maxY) / 2;
	const targetX = canvas.width  / 2 - midX * targetK;
	const targetY = canvas.height / 2 - midY * targetK;

	const startX = transform.x, startY = transform.y, startK = transform.k;
	const duration = 400;
	const t0 = performance.now();
	function step(now) {
		const t = Math.min(1, (now - t0) / duration);
		const ease = 1 - Math.pow(1 - t, 3); // cubic ease-out
		transform.x = startX + (targetX - startX) * ease;
		transform.y = startY + (targetY - startY) * ease;
		transform.k = startK + (targetK - startK) * ease;
		draw();
		if (t < 1) requestAnimationFrame(step);
	}
	requestAnimationFrame(step);
}

function resizeCanvas() {
	const view = document.getElementById('network-view');
	if (!view.classList.contains('active')) return;
	canvas.width = view.offsetWidth;
	canvas.height = view.offsetHeight;
	canvasRect = canvas.getBoundingClientRect();
	rebuildDotGrid();
	generateConstellationStars();
}

let simulation = forceSimulation([])
	.force('link', forceLink([]).id(d => d.id).distance(260).strength(0.1))
	.force('charge', forceManyBody().strength(d => {
		const count = edges.filter(e =>
			(e.source.id || e.source) === d.id ||
			(e.target.id || e.target) === d.id
		).length;
		return -300 - (count * 20);
	}))
	.force('center', forceCenter(600, 400))
	.force('collide', forceCollide(38))
	.force('boundX', forceX(600).strength(0.03))
	.force('boundY', forceY(400).strength(0.03))
	.alphaDecay(0.06)
	.on('tick', draw);

function scheduleAutoSave() {
	if (!currentNetwork) return;
	clearTimeout(autoSaveTimer);
	autoSaveTimer = setTimeout(() => doAutoSave(), 2000);
}

function doAutoSave() {
	if (!currentNetwork) return;
	const tab = tabs.find(t => t.id === activeTabId);
	const data = JSON.stringify({
		name: currentNetwork.name,
		preset: tab?.preset || 'none',
		nodes: nodes.map(n => ({
			id: n.id, label: n.label, x: n.x, y: n.y,
			colour: n.colour, location: n.location,
			notes: n.notes, addedAt: n.addedAt, shape: n.shape,
		})),
		edges: edges.map(e => ({
			source: e.source.id || e.source,
			target: e.target.id || e.target,
			type: e.type, strength: e.strength,
			howMet: e.howMet, since: e.since, notes: e.notes,
		})),
	});
	window.electron.autoSave(currentNetwork.filename, data);
}

function playIntroAnimation() {
	if (introAnimId) cancelAnimationFrame(introAnimId);
	nodes.forEach((n, i) => {
		n._introAlpha = 0;
		n._introDelay = i * 55; // 55 ms stagger between nodes
	});
	const t0 = performance.now();
	function frame(now) {
		const elapsed = now - t0;
		let allDone = true;
		nodes.forEach(n => {
			const t = Math.max(0, Math.min(1, (elapsed - n._introDelay) / 320));
			n._introAlpha = t;
			if (t < 1) allDone = false;
		});
		draw();
		if (allDone) {
			nodes.forEach(n => { delete n._introAlpha; delete n._introDelay; });
			introAnimId = null;
		} else {
			introAnimId = requestAnimationFrame(frame);
		}
	}
	introAnimId = requestAnimationFrame(frame);
}

function drawNodeShape(ctx, nx, ny, r, shape) {
	switch (shape) {
		case 'square':
			ctx.rect(nx - r*1.4, ny - r*1.4, r*2.8, r*2.8);
			break;
		case 'diamond':
			ctx.moveTo(nx, ny - r*1.5);
			ctx.lineTo(nx + r*1.5, ny);
			ctx.lineTo(nx, ny + r*1.5);
			ctx.lineTo(nx - r*1.5, ny);
			ctx.closePath();
			break;
		case 'hexagon': {
			const startAngle = -Math.PI / 6;
			for (let i = 0; i < 6; i++) {
				const angle = startAngle + (i * Math.PI * 2) / 6;
				if (i === 0) ctx.moveTo(nx + r*1.3 * Math.cos(angle), ny + r*1.3 * Math.sin(angle));
				else ctx.lineTo(nx + r*1.3 * Math.cos(angle), ny + r*1.3 * Math.sin(angle));
			}
			ctx.closePath();
			break;
		}
		default: // circle
			ctx.arc(nx, ny, r, 0, Math.PI*2);
			break;
	}
}

function draw() {
	if (!canvas.width || !canvas.height) return;
	ctx.clearRect(0, 0, canvas.width, canvas.height);

	// Background — screen space
	if (constellationMode) {
		ctx.fillStyle = '#04030e';
		ctx.fillRect(0, 0, canvas.width, canvas.height);
		constellationStars.forEach(s => {
			ctx.save();
			ctx.globalAlpha = s.alpha;
			ctx.beginPath();
			ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
			ctx.fillStyle = '#ffffff';
			ctx.fill();
			ctx.restore();
		});
	} else if (dotCanvas) {
		ctx.drawImage(dotCanvas, 0, 0);
	}

	// World space — apply zoom/pan transform
	ctx.save();
	ctx.translate(transform.x, transform.y);
	ctx.scale(transform.k, transform.k);

	const q = searchQuery.toLowerCase();
	const hoveredNode = prevHoverTarget; // node currently under the cursor (or null)

	edges.forEach(edge => {
		const a = edge.source;
		const b = edge.target;
		if (!a || !b) return;

		const aLabel = (typeof a === 'object' ? a.label : '') || '';
		const bLabel = (typeof b === 'object' ? b.label : '') || '';
		const edgeVisible = !q || aLabel.toLowerCase().includes(q) || bLabel.toLowerCase().includes(q);

		const isDraggingEdge = dragging && (
			(typeof a === 'object' && a.id === dragging.id) ||
			(typeof b === 'object' && b.id === dragging.id)
		);

		const strength = edge.strength || 3;
		const isBroken = strength < 0;
		const edgeRGB = getEdgeRGB(edge);
		const isEdgeHovered = edge === hoveredEdge;

		// Is this edge attached to the currently-hovered node?
		const isConnected = hoveredNode && (
			(typeof a === 'object' && a.id === hoveredNode.id) ||
			(typeof b === 'object' && b.id === hoveredNode.id)
		);
		const isDimmed = hoveredNode && !isConnected;

		const colour = isDraggingEdge
			? 'rgba(255, 255, 255, 0.9)'
			: isBroken
				? `rgba(${edgeRGB}, 0.3)`
				: `rgba(${edgeRGB}, 0.6)`;

		const glowColour = isDraggingEdge ? 'rgba(255, 255, 255, 0.2)' : `rgba(${edgeRGB}, 0.15)`;

		const lineWidth = isBroken ? 0.5
			: strength === 1 ? 0.8
			: strength === 2 ? 1.5
			: strength === 3 ? 2.5
			: strength === 4 ? 4
			: 6;

		// Constellation mode — minimal dashed style, skip normal rendering
		if (constellationMode) {
			ctx.save();
			ctx.globalAlpha = isDimmed ? 0.05 : edgeVisible ? 1 : 0.12;
			ctx.setLineDash([3, 8]);
			ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
			ctx.strokeStyle = 'rgba(160, 180, 255, 0.12)';
			ctx.lineWidth = 6; ctx.stroke();
			ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
			ctx.strokeStyle = isConnected ? 'rgba(210, 220, 255, 0.9)' : 'rgba(180, 190, 255, 0.4)';
			ctx.lineWidth = isConnected ? 1.5 : 0.8; ctx.stroke();
			ctx.setLineDash([]);
			ctx.restore();
			return;
		}

		ctx.save();
		// Dim unrelated edges when a node is hovered; respect search visibility
		ctx.globalAlpha = isDimmed ? 0.07 : edgeVisible ? 1 : 0.15;
		if (isBroken) ctx.setLineDash([6, 5]);

		// Edge-hover glow (clicking to delete)
		if (isEdgeHovered) {
			ctx.beginPath();
			ctx.moveTo(a.x, a.y);
			ctx.lineTo(b.x, b.y);
			ctx.strokeStyle = `rgba(${edgeRGB}, 0.25)`;
			ctx.lineWidth = 18;
			ctx.stroke();
		}

		// Node-hover: stronger glow on connected edges
		if (isConnected) {
			ctx.beginPath();
			ctx.moveTo(a.x, a.y);
			ctx.lineTo(b.x, b.y);
			ctx.strokeStyle = `rgba(${edgeRGB}, 0.3)`;
			ctx.lineWidth = 14;
			ctx.stroke();
		}

		ctx.beginPath();
		ctx.moveTo(a.x, a.y);
		ctx.lineTo(b.x, b.y);
		ctx.strokeStyle = glowColour;
		ctx.lineWidth = 8;
		ctx.stroke();

		ctx.beginPath();
		ctx.moveTo(a.x, a.y);
		ctx.lineTo(b.x, b.y);
		ctx.strokeStyle = (isEdgeHovered || isConnected) ? `rgba(${edgeRGB}, 1)` : colour;
		ctx.lineWidth = (isEdgeHovered || isConnected) ? lineWidth + 1.5 : lineWidth;
		ctx.stroke();

		ctx.setLineDash([]);
		ctx.restore();
	});

	nodes.forEach(node => {
		const isBeingDragged = dragging && node.id === dragging.id;
		const isHoverTarget = node.highlighted;
		const isSelected = selectedNode && node.id === selectedNode.id;
		const nodeColour = node.colour || '#7c6fff';
		const isMatch = !q || node.label.toLowerCase().includes(q);

		ctx.save();
		ctx.globalAlpha = isMatch ? 1 : 0.15;

		// Intro animation — fade + scale in per node
		if (node._introAlpha !== undefined) {
			const a = node._introAlpha;
			ctx.globalAlpha *= a;
			const s = 0.6 + a * 0.4; // scale 0.6 → 1.0
			ctx.translate(node.x, node.y);
			ctx.scale(s, s);
			ctx.translate(-node.x, -node.y);
		}

		// Constellation mode — glow ring + centre dot, no fill
		if (constellationMode) {
			const dimNode = hoveredNode && !isHoverTarget;
			if (dimNode) ctx.globalAlpha *= 0.2;
			// Outer radial glow
			const grad = ctx.createRadialGradient(node.x, node.y, 0, node.x, node.y, 40);
			grad.addColorStop(0, nodeColour + '50');
			grad.addColorStop(1, nodeColour + '00');
			ctx.beginPath(); ctx.arc(node.x, node.y, 40, 0, Math.PI * 2);
			ctx.fillStyle = grad; ctx.fill();
			// Ring
			ctx.beginPath(); ctx.arc(node.x, node.y, 10, 0, Math.PI * 2);
			ctx.strokeStyle = isHoverTarget ? '#ffffff' : nodeColour;
			ctx.lineWidth = isHoverTarget ? 2.5 : 1.2; ctx.stroke();
			// Centre dot
			ctx.beginPath(); ctx.arc(node.x, node.y, 3, 0, Math.PI * 2);
			ctx.fillStyle = '#ffffff'; ctx.fill();
			// Label below node
			ctx.font = '500 12px -apple-system, sans-serif';
			ctx.textAlign = 'center'; ctx.textBaseline = 'top';
			ctx.fillStyle = isHoverTarget ? 'rgba(255,255,255,0.95)' : 'rgba(190,200,255,0.55)';
			ctx.fillText(capitalize(node.label), node.x, node.y + 18);
			ctx.restore();
			return;
		}

		// Multi-select ring
		if (selectedNodes.has(node.id)) {
			ctx.beginPath();
			ctx.arc(node.x, node.y, 40, 0, Math.PI * 2);
			ctx.strokeStyle = 'rgba(124,111,255,0.8)';
			ctx.lineWidth = 2;
			ctx.stroke();
		}

		// Extra outer glow when hovered
		if (isHoverTarget) {
			ctx.beginPath();
			ctx.arc(node.x, node.y, 54, 0, Math.PI * 2);
			ctx.fillStyle = nodeColour + '18';
			ctx.fill();
		}

		ctx.beginPath();
		ctx.arc(node.x, node.y, 44, 0, Math.PI * 2);
		ctx.fillStyle = isBeingDragged
			? 'rgba(255,255,255,0.08)'
			: isHoverTarget
				? nodeColour + '40'
				: nodeColour + '26';
		ctx.fill();

		ctx.beginPath();
		ctx.arc(node.x, node.y, 38, 0, Math.PI * 2);
		ctx.fillStyle = isBeingDragged
			? 'rgba(255,255,255,0.12)'
			: isHoverTarget
				? nodeColour + '55'
				: nodeColour + '30';
		ctx.fill();

		ctx.beginPath();
		drawNodeShape(ctx, node.x, node.y, 30, node.shape || 'circle');
		ctx.fillStyle = isBeingDragged ? '#2e2e3e' : '#1e1b2e';
		ctx.fill();
		ctx.strokeStyle = isBeingDragged ? '#ffffff' : (isHoverTarget || isSelected) ? '#ffffff' : nodeColour;
		ctx.lineWidth = isBeingDragged || isHoverTarget || isSelected ? 2.5 : 1.5;
		ctx.stroke();

		ctx.font = isHoverTarget ? '600 13px -apple-system, sans-serif' : '500 13px -apple-system, sans-serif';
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		ctx.fillStyle = isHoverTarget ? '#ffffff' : isBeingDragged ? '#ffffff' : '#e0ddff';
		ctx.fillText(capitalize(node.label), node.x, node.y);

		ctx.restore();
	});

	if (particles.length === 0) { ctx.restore(); return; }
	particles = particles.filter(p => p.alpha > 0);
	particles.forEach(p => {
		p.x += p.vx; p.y += p.vy;
		p.vx *= 0.92; p.vy *= 0.92;
		p.alpha -= 0.03;
		ctx.save();
		ctx.globalAlpha = p.alpha;
		ctx.beginPath();
		ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
		ctx.fillStyle = p.colour;
		ctx.fill();
		ctx.restore();
	});

	ctx.restore(); // end world-space transform

	// Box selection rect — screen space
	if (isBoxSelecting && boxSelectStart && boxSelectCurrent) {
		const sx1 = boxSelectStart.sx, sy1 = boxSelectStart.sy;
		const sx2 = boxSelectCurrent.sx, sy2 = boxSelectCurrent.sy;
		ctx.save();
		ctx.strokeStyle = 'rgba(124,111,255,0.7)';
		ctx.fillStyle = 'rgba(124,111,255,0.07)';
		ctx.lineWidth = 1.5;
		ctx.setLineDash([5, 4]);
		ctx.beginPath();
		ctx.rect(Math.min(sx1,sx2), Math.min(sy1,sy2), Math.abs(sx2-sx1), Math.abs(sy2-sy1));
		ctx.fill(); ctx.stroke();
		ctx.setLineDash([]);
		ctx.restore();
	}
}

function popNode(node) {
	for (let i = 0; i < 120; i++) {
		const angle = Math.random() * Math.PI * 2;
		const speed = 2 + Math.random() * 5;
		particles.push({
			x: node.x, y: node.y,
			vx: Math.cos(angle) * speed,
			vy: Math.sin(angle) * speed,
			alpha: 1,
			radius: 0.5 + Math.random() * 1.5,
			colour: Math.random() > 0.5 ? '#ffffff' : '#bdb7f7',
		});
	}
}

function popEdge(edge) {
	const a = edge.source, b = edge.target;
	if (!a || !b) return;
	const steps = 10;
	const rgb = getEdgeRGB(edge);
	for (let i = 0; i <= steps; i++) {
		const t = i / steps;
		const x = a.x + (b.x - a.x) * t;
		const y = a.y + (b.y - a.y) * t;
		for (let j = 0; j < 5; j++) {
			const angle = Math.random() * Math.PI * 2;
			const speed = 0.8 + Math.random() * 2.5;
			particles.push({
				x, y,
				vx: Math.cos(angle) * speed,
				vy: Math.sin(angle) * speed,
				alpha: 0.7 + Math.random() * 0.3,
				radius: 0.5 + Math.random() * 1.5,
				colour: `rgb(${rgb})`,
			});
		}
	}
}

function spawnNode(x, y) {
	for (let i = 0; i < 80; i++) {
		const angle = Math.random() * Math.PI * 2;
		const spread = 50 + Math.random() * 70;
		const speed = 2 + Math.random() * 4;
		particles.push({
			x: x + Math.cos(angle) * spread,
			y: y + Math.sin(angle) * spread,
			vx: -Math.cos(angle) * speed, // inward
			vy: -Math.sin(angle) * speed,
			alpha: 0.5 + Math.random() * 0.5,
			radius: 0.5 + Math.random() * 1.5,
			colour: Math.random() > 0.5 ? '#ffffff' : '#bdb7f7',
		});
	}
}

function toWorld(clientX, clientY) {
	return {
		x: (clientX - canvasRect.left - transform.x) / transform.k,
		y: (clientY - canvasRect.top  - transform.y) / transform.k,
	};
}

function hitTest(x, y, radius = 30) {
	return nodes.find(node => {
		const dx = node.x - x, dy = node.y - y;
		return Math.sqrt(dx*dx + dy*dy) < radius;
	});
}

function hitTestEdge(x, y) {
	return edges.find(edge => {
		const a = edge.source, b = edge.target;
		if (!a || !b) return false;
		const dx = b.x - a.x, dy = b.y - a.y;
		const len = Math.sqrt(dx*dx + dy*dy);
		if (len === 0) return false;
		const t = Math.max(0, Math.min(1, ((x-a.x)*dx + (y-a.y)*dy) / (len*len)));
		const px = a.x + t*dx - x, py = a.y + t*dy - y;
		return Math.sqrt(px*px + py*py) < 8;
	});
}

function reorganise() {
	if (!selectedNode) return;
	const cx = (canvas.width / 2 - transform.x) / transform.k;
	const cy = (canvas.height / 2 - transform.y) / transform.k;
	selectedNode.fx = cx;
	selectedNode.fy = cy;
	setTimeout(() => { if (selectedNode) { selectedNode.fx = null; selectedNode.fy = null; } }, 1500);
	simulation.alpha(0.8).restart();
}

function snapshot() {
	const tab = tabs.find(t => t.id === activeTabId);
	if (!tab || tab.type !== 'network') return;
	const state = {
		nodes: nodes.map(n => ({ id: n.id, label: n.label, x: n.x, y: n.y, colour: n.colour, location: n.location, notes: n.notes, addedAt: n.addedAt, shape: n.shape })),
		edges: edges.map(e => ({ source: e.source.id || e.source, target: e.target.id || e.target, type: e.type, strength: e.strength, howMet: e.howMet, since: e.since, notes: e.notes })),
	};
	tab.history.splice(tab.historyIndex + 1);
	tab.history.push(state);
	if (tab.history.length > 50) tab.history.shift();
	else tab.historyIndex++;
}

function restoreSnapshot(state) {
	nodes = state.nodes.map(n => ({ ...n }));
	edges = state.edges.map(e => ({ ...e }));
	simulation.nodes(nodes);
	simulation.force('link', forceLink(edges).id(d => d.id).distance(260).strength(0.1));
	simulation.alpha(0.2).restart();
	if (selectedNode) {
		const refreshed = nodes.find(n => n.id === selectedNode.id);
		if (refreshed) openPanel(refreshed); else closePanel();
	}
	selectedNodes = new Set([...selectedNodes].filter(id => nodes.some(n => n.id === id)));
	scheduleAutoSave();
	draw();
}

function openPanel(node) {
	selectedNode = node;
	const panel = document.getElementById('side-panel');
	document.getElementById('panel-name').value = capitalize(node.label) || '';
	document.getElementById('panel-notes').value = node.notes || '';
	document.getElementById('panel-location').value = node.location || '';
	document.getElementById('panel-avatar').style.background = node.colour || '#7c6fff';
	document.getElementById('panel-date').textContent = node.addedAt
		? 'Added ' + new Date(node.addedAt).toLocaleDateString() : '';

	const connList = document.getElementById('panel-connections');
	connList.innerHTML = '';
	const connected = edges.filter(e => e.source.id === node.id || e.target.id === node.id);

	if (connected.length === 0) {
		connList.innerHTML = '<span style="font-size:12px;color:rgba(255,255,255,0.2);">No connections yet</span>';
	} else {
		connected.forEach(edge => {
			const other = edge.source.id === node.id ? edge.target : edge.source;
			const wrapper = document.createElement('div');
			wrapper.style.cssText = 'border-radius:8px;overflow:hidden;margin-bottom:4px;';

			const row = document.createElement('div');
			row.style.cssText = 'display:flex;align-items:center;gap:8px;padding:6px 10px;background:rgba(255,255,255,0.05);cursor:pointer;';

			const rgb = getEdgeRGB(edge);
			const strengthLabel = STRENGTH_LABELS[String(edge.strength)] || 'Moderate';

			row.innerHTML = `
				<div class="conn-dot" style="width:10px;height:10px;border-radius:50%;background:rgba(${rgb},0.8);flex-shrink:0;"></div>
				<span style="font-size:13px;color:rgba(255,255,255,0.7);flex:1;">${capitalize(other.label)}</span>
				<span class="conn-strength-label" style="font-size:11px;color:rgba(255,255,255,0.25);">${strengthLabel}</span>
				<span style="font-size:11px;color:rgba(255,255,255,0.2);">▾</span>
			`;

			const detail = document.createElement('div');
			detail.style.cssText = 'display:none;padding:10px;background:rgba(255,255,255,0.03);border-top:1px solid rgba(255,255,255,0.05);';

			const currentCat = getEdgeCategoryForType(edge.type || 'friends');
			const tab = tabs.find(t => t.id === activeTabId);
			const edgeOrder = NETWORK_PRESETS[tab?.preset || 'none']?.edgeOrder;
			const catKeys = edgeOrder || Object.keys(EDGE_TYPES);
			const catOptionsHTML = catKeys.map(k => `<option value="${k}"${k === currentCat ? ' selected' : ''}>${EDGE_TYPES[k].label}</option>`).join('');

			const subBtnsHTML = EDGE_TYPES[currentCat].sub.map(sub => {
				const active = edge.type === sub.key;
				return `<button class="conn-type-btn" data-type="${sub.key}" style="
					padding:3px 9px;border-radius:20px;font-size:11px;cursor:pointer;
					border:1px solid rgba(${sub.rgb},${active ? '0.6' : '0.2'});
					background:${active ? `rgba(${sub.rgb},0.25)` : 'transparent'};
					color:${active ? '#fff' : 'rgba(255,255,255,0.4)'};
				">${sub.label}</button>`;
			}).join('');

			detail.innerHTML = `
				<div style="font-size:11px;color:rgba(255,255,255,0.3);letter-spacing:0.08em;text-transform:uppercase;margin-bottom:6px;">Category</div>
				<select class="conn-category" style="width:100%;padding:7px 10px;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.1);border-radius:6px;color:#e0ddff;font-size:12px;outline:none;margin-bottom:10px;">${catOptionsHTML}</select>
				<div class="conn-sub-btns" style="display:flex;flex-wrap:wrap;gap:3px;margin-bottom:12px;">${subBtnsHTML}</div>
				<div style="font-size:11px;color:rgba(255,255,255,0.3);letter-spacing:0.08em;text-transform:uppercase;margin:0 0 4px;">Strength</div>
				<div style="display:flex;align-items:center;gap:8px;margin-bottom:12px;">
					<input class="conn-strength" type="range" min="-2" max="5" step="1" value="${edge.strength || 3}" style="flex:1;" />
					<span class="strength-label" style="font-size:11px;color:rgba(255,255,255,0.4);min-width:55px;text-align:right;">${strengthLabel}</span>
				</div>
				<div style="font-size:11px;color:rgba(255,255,255,0.3);letter-spacing:0.08em;text-transform:uppercase;margin-bottom:6px;">How they met</div>
				<input class="conn-howmet" type="text" placeholder="e.g. university, work..." value="${edge.howMet || ''}" style="width:100%;padding:7px 10px;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.1);border-radius:6px;color:#e0ddff;font-size:12px;outline:none;box-sizing:border-box;margin-bottom:10px;"/>
				<div style="font-size:11px;color:rgba(255,255,255,0.3);letter-spacing:0.08em;text-transform:uppercase;margin-bottom:6px;">Since</div>
				<input class="conn-since" type="date" value="${edge.since || ''}" style="width:100%;padding:7px 10px;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.1);border-radius:6px;color:#e0ddff;font-size:12px;outline:none;box-sizing:border-box;margin-bottom:10px;"/>
				<div style="font-size:11px;color:rgba(255,255,255,0.3);letter-spacing:0.08em;text-transform:uppercase;margin-bottom:6px;">Notes</div>
				<textarea class="conn-notes" style="width:100%;height:60px;padding:7px 10px;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.1);border-radius:6px;color:#e0ddff;font-size:12px;outline:none;resize:none;font-family:inherit;box-sizing:border-box;">${edge.notes || ''}</textarea>
			`;

			row.addEventListener('click', () => {
				const isOpen = detail.style.display === 'block';
				detail.style.display = isOpen ? 'none' : 'block';
				row.querySelector('span:last-child').textContent = isOpen ? '▾' : '▴';
			});

			detail.querySelector('.conn-category').addEventListener('change', function() {
				snapshot();
				const newCat = this.value;
				const subs = EDGE_TYPES[newCat].sub;
				edge.type = subs[0].key;
				const subContainer = detail.querySelector('.conn-sub-btns');
				subContainer.innerHTML = subs.map(sub => {
					const active = edge.type === sub.key;
					return `<button class="conn-type-btn" data-type="${sub.key}" style="padding:3px 9px;border-radius:20px;font-size:11px;cursor:pointer;border:1px solid rgba(${sub.rgb},${active?'0.6':'0.2'});background:${active?`rgba(${sub.rgb},0.25)`:'transparent'};color:${active?'#fff':'rgba(255,255,255,0.4)'};">${sub.label}</button>`;
				}).join('');
				subContainer.querySelectorAll('.conn-type-btn').forEach(btn => {
					btn.addEventListener('click', () => {
						snapshot();
						edge.type = btn.dataset.type;
						subContainer.querySelectorAll('.conn-type-btn').forEach(b => {
							const sub = Object.values(EDGE_TYPES).flatMap(c=>c.sub).find(s=>s.key===b.dataset.type);
							const a = b.dataset.type === edge.type;
							b.style.border = `1px solid rgba(${sub.rgb},${a?'0.6':'0.2'})`;
							b.style.background = a ? `rgba(${sub.rgb},0.25)` : 'transparent';
							b.style.color = a ? '#fff' : 'rgba(255,255,255,0.4)';
						});
						row.querySelector('.conn-dot').style.background = `rgba(${getEdgeRGB(edge)},0.8)`;
						draw(); scheduleAutoSave();
					});
				});
				row.querySelector('.conn-dot').style.background = `rgba(${getEdgeRGB(edge)},0.8)`;
				draw(); scheduleAutoSave();
			});

			detail.querySelectorAll('.conn-type-btn').forEach(btn => {
				btn.addEventListener('click', () => {
					snapshot();
					edge.type = btn.dataset.type;
					detail.querySelectorAll('.conn-type-btn').forEach(b => {
						const sub = Object.values(EDGE_TYPES).flatMap(c=>c.sub).find(s=>s.key===b.dataset.type);
						const a = b.dataset.type === edge.type;
						b.style.border = `1px solid rgba(${sub.rgb},${a?'0.6':'0.2'})`;
						b.style.background = a ? `rgba(${sub.rgb},0.25)` : 'transparent';
						b.style.color = a ? '#fff' : 'rgba(255,255,255,0.4)';
					});
					row.querySelector('.conn-dot').style.background = `rgba(${getEdgeRGB(edge)},0.8)`;
					draw(); scheduleAutoSave();
				});
			});

			detail.querySelector('.conn-strength').addEventListener('mousedown', () => snapshot());
			detail.querySelector('.conn-strength').addEventListener('input', function() {
				edge.strength = parseInt(this.value);
				const label = STRENGTH_LABELS[String(edge.strength)] || 'Moderate';
				detail.querySelector('.strength-label').textContent = label;
				row.querySelector('.conn-strength-label').textContent = label;
				simulation.alpha(0.1).restart();
				draw(); scheduleAutoSave();
			});

			detail.querySelector('.conn-howmet').addEventListener('focus', () => snapshot());
			detail.querySelector('.conn-howmet').addEventListener('input', function() { edge.howMet = this.value; scheduleAutoSave(); });
			detail.querySelector('.conn-since').addEventListener('focus', () => snapshot());
			detail.querySelector('.conn-since').addEventListener('input', function() { edge.since = this.value; scheduleAutoSave(); });
			detail.querySelector('.conn-notes').addEventListener('focus', () => snapshot());
			detail.querySelector('.conn-notes').addEventListener('input', function() { edge.notes = this.value; scheduleAutoSave(); });

			wrapper.appendChild(row);
			wrapper.appendChild(detail);
			connList.appendChild(wrapper);
		});
	}

	document.querySelectorAll('.shape-btn').forEach(btn => {
		btn.classList.toggle('active', (node.shape || 'circle') === btn.dataset.shape);
	});

	panel.style.opacity = '1';
	panel.style.transform = 'translateY(-50%) scale(1)';
	panel.style.pointerEvents = 'all';
}

function closePanel() {
	selectedNode = null;
	const panel = document.getElementById('side-panel');
	panel.style.opacity = '0';
	panel.style.transform = 'translateY(-50%) scale(0)';
	panel.style.pointerEvents = 'none';
	document.getElementById('colour-picker').style.display = 'none';
}

function showView(viewId) {
	document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
	document.getElementById(viewId).classList.add('active');
	if (viewId === 'network-view') {
		requestAnimationFrame(() => {
			resizeCanvas();
			simulation.force('center', forceCenter(canvas.width/2, canvas.height/2));
			simulation.force('boundX', forceX(canvas.width/2).strength(0.03));
			simulation.force('boundY', forceY(canvas.height/2).strength(0.03));
			simulation.alpha(0.3).restart();
		});
	}
}

function renderTabs() {
	const bar = document.getElementById('tab-bar');
	const btn = document.getElementById('new-tab-btn');
	bar.querySelectorAll('.tab').forEach(t => t.remove());
	tabs.forEach(tab => {
		const el = document.createElement('div');
		el.className = 'tab' + (tab.id === activeTabId ? ' active' : '');
		if (tab.type === 'home') {
			el.innerHTML = `<span class="tab-name">Home</span>`;
		} else {
			el.innerHTML = `<span class="tab-name">${tab.name}</span><span class="tab-close">×</span>`;
			el.querySelector('.tab-close').addEventListener('click', e => { e.stopPropagation(); closeTab(tab.id); });
		}
		el.addEventListener('click', () => switchToTab(tab.id));
		bar.insertBefore(el, btn);
	});
}

function switchToTab(tabId) {
	if (activeTabId && activeTabId !== tabId) {
		if (autoSaveTimer) { clearTimeout(autoSaveTimer); autoSaveTimer = null; doAutoSave(); }
		const prev = tabs.find(t => t.id === activeTabId);
		if (prev && prev.type === 'network') {
			prev.nodes = nodes;
			prev.edges = edges;
			prev.currentNetwork = currentNetwork;
			prev.transform = { ...transform };
			prev.constellationMode = constellationMode;
			prev.rigidMode = rigidMode;
		}
	}
	activeTabId = tabId;
	const tab = tabs.find(t => t.id === tabId);
	if (!tab) return;

	// Reset search on tab switch
	searchQuery = '';
	const si = document.getElementById('search-input');
	const sc = document.getElementById('search-clear');
	if (si) si.value = '';
	if (sc) sc.style.display = 'none';

	selectedNodes.clear();
	isBoxSelecting = false;
	isMultiDragging = false;
	multiDragOffsets = [];

	if (tab.type === 'home') {
		closePanel();
		currentNetwork = null;
		nodes = []; edges = [];
		transform = { x: 0, y: 0, k: 1 };
		showView('home-view');
		refreshHomeScreen();
	} else {
		nodes = tab.nodes || [];
		edges = tab.edges || [];
		currentNetwork = tab.currentNetwork;
		transform = tab.transform ? { ...tab.transform } : { x: 0, y: 0, k: 1 };
		constellationMode = tab.constellationMode || false;
		rigidMode = tab.rigidMode || false;
		document.getElementById('btn-constellation').classList.toggle('active', constellationMode);
		document.getElementById('btn-rigid').classList.toggle('active', rigidMode);
		simulation.nodes(nodes);
		simulation.force('link', forceLink(edges).id(d => d.id).distance(260).strength(0.1));
		simulation.alpha(0.5).restart();
		showView('network-view');
		// Seed history if this is first load
		if (tab.history.length === 0) snapshot();
		// Play staggered intro
		if (introAnimId) cancelAnimationFrame(introAnimId);
		setTimeout(() => playIntroAnimation(), 80);
	}
	renderTabs();
}

function openNetworkInTab(data, networkMeta) {
	const existing = tabs.find(t => t.currentNetwork && t.currentNetwork.filename === networkMeta.filename);
	if (existing) { switchToTab(existing.id); return; }
	const tabId = 'net-' + Date.now();
	tabs.push({ id: tabId, type: 'network', name: networkMeta.name, currentNetwork: networkMeta, nodes: data.nodes || [], edges: data.edges || [], history: [], historyIndex: -1, transform: { x: 0, y: 0, k: 1 }, preset: data.preset || 'none' });
	switchToTab(tabId);
}

function closeTab(tabId) {
	const idx = tabs.findIndex(t => t.id === tabId);
	if (idx === -1 || tabs[idx].type === 'home') return;
	const wasActive = activeTabId === tabId;
	tabs.splice(idx, 1);
	if (wasActive) {
		const next = tabs[Math.min(idx, tabs.length - 1)];
		activeTabId = null;
		switchToTab(next.id);
	} else {
		renderTabs();
	}
}

function updateTabName(name) {
	const tab = tabs.find(t => t.id === activeTabId);
	if (tab) { tab.name = name; renderTabs(); }
}

async function refreshHomeScreen() {
	const networks = await window.electron.listNetworks();
	const grid = document.getElementById('networks-grid');
	grid.innerHTML = '';

	networks.forEach(net => {
		const card = document.createElement('div');
		card.className = 'network-card';
		card.innerHTML = `
			<div class="card-actions">
				<div class="card-duplicate" title="Duplicate">⧉</div>
				<div class="card-delete" title="Delete">×</div>
			</div>
			<h3>${net.name}</h3>
			<p>${net.nodeCount} people · ${net.edgeCount} connections</p>
			<p style="margin-top:4px;">${new Date(net.lastModified).toLocaleDateString()}</p>
		`;
		card.querySelector('.card-duplicate').addEventListener('click', (e) => {
			e.stopPropagation();
			duplicateNetwork(net);
		});
		card.querySelector('.card-delete').addEventListener('click', async (e) => {
			e.stopPropagation();
			if (confirm(`Delete "${net.name}"?`)) {
				await window.electron.deleteNetwork(net.filename);
				refreshHomeScreen();
			}
		});
		card.addEventListener('click', async () => {
			const raw = await window.electron.loadNetwork(net.filename);
			const data = JSON.parse(raw);
			openNetworkInTab(data, { filename: net.filename, name: net.name });
		});

		grid.appendChild(card);
	});

	const newCard = document.createElement('div');
	newCard.className = 'new-network-card';
	newCard.innerHTML = `<span style="font-size:20px;">+</span><span>New network</span>`;
	newCard.addEventListener('click', () => showNamePrompt());
	grid.appendChild(newCard);
}

function showNamePrompt() {
	document.getElementById('name-prompt').style.display = 'block';
	document.getElementById('name-prompt-input').value = '';
	document.getElementById('name-prompt-input').focus();
}

function createNewNetwork(name, preset = 'none') {
	const filename = name.toLowerCase().replace(/\s+/g, '-') + '-' + Date.now() + '.json';
	const networkMeta = { filename, name };
	const data = { name, preset, nodes: [], edges: [] };
	window.electron.autoSave(filename, JSON.stringify(data));
	openNetworkInTab(data, networkMeta);
}

function showPresetPrompt(name) {
	pendingNetworkName = name;
	document.getElementById('preset-prompt').style.display = 'block';
}

async function duplicateNetwork(net) {
	const raw = await window.electron.loadNetwork(net.filename);
	const data = JSON.parse(raw);
	data.name = data.name + ' (copy)';
	const filename = data.name.toLowerCase().replace(/\s+/g, '-') + '-' + Date.now() + '.json';
	window.electron.autoSave(filename, JSON.stringify(data));
	refreshHomeScreen();
}

document.getElementById('name-prompt-ok').addEventListener('click', (e) => {
	e.stopPropagation();
	const name = document.getElementById('name-prompt-input').value.trim();
	if (!name) return;
	document.getElementById('name-prompt').style.display = 'none';
	showPresetPrompt(capitalize(name));
});

document.getElementById('name-prompt-cancel').addEventListener('click', (e) => {
    e.stopPropagation();
	document.getElementById('name-prompt').style.display = 'none';
    pendingClick = null;
});

document.getElementById('name-prompt-input').addEventListener('keydown', e => {
	if (e.key === 'Enter') document.getElementById('name-prompt-ok').click();
	if (e.key === 'Escape') document.getElementById('name-prompt-cancel').click();
});

document.getElementById('new-tab-btn').addEventListener('click', () => {
	showNamePrompt();
});

canvas.addEventListener('mousedown', function(event) {
	const sx = event.clientX - canvasRect.left, sy = event.clientY - canvasRect.top;
	mouseDownX = sx;
	mouseDownY = sy;
	const { x: wx, y: wy } = toWorld(event.clientX, event.clientY);
	const hit = hitTest(wx, wy);

	if (hit && event.shiftKey) {
		// Shift+click node → toggle in selection
		if (selectedNodes.has(hit.id)) selectedNodes.delete(hit.id);
		else selectedNodes.add(hit.id);
		draw(); return;
	}

	if (!hit && event.shiftKey) {
		// Shift+drag empty → box select
		isBoxSelecting = true;
		boxSelectStart = { sx, sy, wx, wy };
		boxSelectCurrent = { sx, sy, wx, wy };
		return;
	}

	if (hit && selectedNodes.has(hit.id) && selectedNodes.size > 0) {
		// Click on selected node → group drag
		snapshot();
		isMultiDragging = true;
		multiDragOffsets = [...selectedNodes].map(id => {
			const n = nodes.find(n => n.id === id);
			return n ? { node: n, ox: n.x - wx, oy: n.y - wy } : null;
		}).filter(Boolean);
		multiDragOffsets.forEach(({ node: n }) => { n.fx = n.x; n.fy = n.y; });
		simulation.alphaTarget(0.3).restart();
		return;
	}

	// Normal single-node drag or pan
	if (selectedNodes.size > 0) { selectedNodes.clear(); }
	if (hit) {
		snapshot();
		dragging = hit;
		dragging.fx = dragging.x;
		dragging.fy = dragging.y;
		preExistingEdges = edges.map(e => ({
			sourceId: e.source.id || e.source,
			targetId: e.target.id || e.target,
		}));
		// In rigid mode don't heat the simulation — other nodes must stay frozen
		if (!rigidMode) simulation.alphaTarget(0.3).restart();
	} else {
		isPanning = true;
		panStartX = sx; panStartY = sy;
		panStartTX = transform.x; panStartTY = transform.y;
	}
});

canvas.addEventListener('mousemove', function(event) {
	const sx = event.clientX - canvasRect.left, sy = event.clientY - canvasRect.top;

	if (isBoxSelecting) {
		const { x: wx, y: wy } = toWorld(event.clientX, event.clientY);
		boxSelectCurrent = { sx, sy, wx, wy };
		draw(); return;
	}
	if (isMultiDragging) {
		const { x: wx, y: wy } = toWorld(event.clientX, event.clientY);
		multiDragOffsets.forEach(({ node: n, ox, oy }) => {
			n.fx = wx + ox; n.fy = wy + oy;
			n.x = n.fx; n.y = n.fy; // keep x/y in sync when sim isn't driving
		});
		if (!rigidMode) simulation.alpha(0.1).restart();
		draw(); return;
	}

	if (isPanning) {
		transform.x = panStartTX + (sx - panStartX);
		transform.y = panStartTY + (sy - panStartY);
		draw();
		return;
	}

	if (!dragging) {
		const { x: wx, y: wy } = toWorld(event.clientX, event.clientY);

		// Node hover
		const newNodeHover = hitTest(wx, wy) || null;
		if (newNodeHover !== prevHoverTarget) {
			if (prevHoverTarget) prevHoverTarget.highlighted = false;
			if (newNodeHover) newNodeHover.highlighted = true;
			prevHoverTarget = newNodeHover;
		}

		// Edge hover (only when not over a node)
		hoveredEdge = newNodeHover ? null : hitTestEdge(wx, wy);

		canvas.style.cursor = (newNodeHover || hoveredEdge) ? 'pointer' : '';
		draw();
		return;
	}
	const { x: wx, y: wy } = toWorld(event.clientX, event.clientY);
	throwVX = wx - dragging.fx;
	throwVY = wy - dragging.fy;
	dragging.fx = wx;
	dragging.fy = wy;
	// In rigid mode the sim isn't ticking, so manually sync x/y and redraw
	if (rigidMode) { dragging.x = wx; dragging.y = wy; draw(); }

	hoverTarget = nodes.find(node => {
		if (node === dragging) return false;
		const dx = node.x - wx, dy = node.y - wy;
		return Math.sqrt(dx*dx + dy*dy) < 110;
	}) || null;

	// Only update highlight on the nodes that changed
	if (prevHoverTarget && prevHoverTarget !== hoverTarget) prevHoverTarget.highlighted = false;
	if (hoverTarget) hoverTarget.highlighted = true;
	prevHoverTarget = hoverTarget;

	if (hoverTarget) {
		const wasConnected = preExistingEdges.find(e =>
			(e.sourceId === dragging.id && e.targetId === hoverTarget.id) ||
			(e.sourceId === hoverTarget.id && e.targetId === dragging.id)
		);
		if (!wasConnected) {
			const existing = edges.find(e =>
				(e.source.id === dragging.id && e.target.id === hoverTarget.id) ||
				(e.source.id === hoverTarget.id && e.target.id === dragging.id)
			);
			if (!existing) {
				edges.push({ source: dragging.id, target: hoverTarget.id, type: 'friends', strength: 3, _createdAt: Date.now() });
				simulation.force('link').links(edges);
				simulation.alpha(0.3).restart();
				scheduleAutoSave();
			}
		}
	}

});

canvas.addEventListener('mouseup', function(event) {
	const sx = event.clientX - canvasRect.left, sy = event.clientY - canvasRect.top;

	if (isBoxSelecting) {
		isBoxSelecting = false;
		if (boxSelectStart && boxSelectCurrent) {
			const wx1 = Math.min(boxSelectStart.wx, boxSelectCurrent.wx);
			const wx2 = Math.max(boxSelectStart.wx, boxSelectCurrent.wx);
			const wy1 = Math.min(boxSelectStart.wy, boxSelectCurrent.wy);
			const wy2 = Math.max(boxSelectStart.wy, boxSelectCurrent.wy);
			nodes.forEach(n => {
				if (n.x >= wx1 && n.x <= wx2 && n.y >= wy1 && n.y <= wy2) selectedNodes.add(n.id);
			});
		}
		boxSelectStart = null; boxSelectCurrent = null;
		draw(); return;
	}
	if (isMultiDragging) {
		isMultiDragging = false;
		if (rigidMode) {
			multiDragOffsets.forEach(({ node: n }) => { n.fx = n.x; n.fy = n.y; });
		} else {
			multiDragOffsets.forEach(({ node: n }) => { n.fx = null; n.fy = null; });
		}
		multiDragOffsets = [];
		simulation.alphaTarget(0);
		return;
	}

	if (isPanning) {
		const dx = sx - mouseDownX, dy = sy - mouseDownY;
		const didPan = Math.sqrt(dx*dx + dy*dy) > 5;
		isPanning = false;
		if (didPan) return;
		// Fell through: was a stationary click on empty space — handled below
	}

	if (dragging) {
		const dx = sx - mouseDownX, dy = sy - mouseDownY;
		const didMove = Math.sqrt(dx*dx + dy*dy) > 5;
		if (!didMove) openPanel(dragging);

		if (hoverTarget) {
			const wasConnected = preExistingEdges.find(e =>
				(e.sourceId === dragging.id && e.targetId === hoverTarget.id) ||
				(e.sourceId === hoverTarget.id && e.targetId === dragging.id)
			);
			if (wasConnected) {
				edges = edges.filter(e =>
					!(e.source.id === dragging.id && e.target.id === hoverTarget.id) &&
					!(e.source.id === hoverTarget.id && e.target.id === dragging.id)
				);
				simulation.force('link').links(edges);
				simulation.alpha(0.3).restart();
				scheduleAutoSave();
			}
		}

		if (prevHoverTarget) { prevHoverTarget.highlighted = false; prevHoverTarget = null; }
		hoverTarget = null;
		preExistingEdges = [];
		if (rigidMode) {
			dragging.fx = dragging.x;
			dragging.fy = dragging.y;
			draw();
		} else {
			dragging.vx = throwVX;
			dragging.vy = throwVY;
			dragging.fx = null;
			dragging.fy = null;
			simulation.alphaTarget(0).restart();
		}
		dragging = null;
		return;
	}

	const { x, y } = toWorld(event.clientX, event.clientY);
	const hit = hitTest(x, y);

	if (!hit) {
		const edgeHit = hitTestEdge(x, y);
		if (edgeHit) {
			snapshot();
			popEdge(edgeHit);
			hoveredEdge = null;
			canvas.style.cursor = '';
			edges = edges.filter(e => e !== edgeHit);
			simulation.force('link').links(edges);
			simulation.alpha(0.3).restart();
			if (selectedNode) openPanel(selectedNode);
			scheduleAutoSave();
			return;
		}
		if (selectedNode) { closePanel(); return; }
		pendingClick = { x, y }; // world coords — correct for node placement
		document.getElementById('prompt-box').style.display = 'block';
		document.getElementById('prompt-input').value = '';
		document.getElementById('prompt-input').focus();
	}
});

canvas.addEventListener('contextmenu', function(event) {
	event.preventDefault();
	const { x, y } = toWorld(event.clientX, event.clientY);
	const hit = hitTest(x, y, 50); // larger radius — more forgiving for right-click
	if (hit) {
		snapshot();
		popNode(hit);
		nodes = nodes.filter(n => n.id !== hit.id);
		edges = edges.filter(e => e.source.id !== hit.id && e.target.id !== hit.id);
		simulation.nodes(nodes);
		simulation.force('link').links(edges);
		simulation.alpha(0.3).restart();
		scheduleAutoSave();
	}
});

canvas.addEventListener('mouseleave', function() {
	if (prevHoverTarget) { prevHoverTarget.highlighted = false; prevHoverTarget = null; }
	if (hoveredEdge) { hoveredEdge = null; }
	canvas.style.cursor = '';
	draw();
});

canvas.addEventListener('wheel', function(event) {
	event.preventDefault();
	applyZoom(
		event.deltaY < 0 ? 1.1 : 1 / 1.1,
		event.clientX - canvasRect.left,
		event.clientY - canvasRect.top
	);
}, { passive: false });

document.getElementById('prompt-ok').addEventListener('click', function() {
	const name = document.getElementById('prompt-input').value.trim();
	if (name && pendingClick) {
		snapshot();
		nodes.push({
			id: (nodes.length ? Math.max(...nodes.map(n => n.id)) : 0) + 1,
			label: capitalize(name),
			x: pendingClick.x, y: pendingClick.y,
			addedAt: Date.now(),
		});
		spawnNode(pendingClick.x, pendingClick.y);
		simulation.nodes(nodes);
		simulation.alpha(0.5).restart();
		scheduleAutoSave();
	}
	document.getElementById('prompt-box').style.display = 'none';
	pendingClick = null;
});

document.getElementById('prompt-cancel').addEventListener('click', () => {
	document.getElementById('prompt-box').style.display = 'none';
	pendingClick = null;
});

document.getElementById('prompt-input').addEventListener('keydown', e => {
	if (e.key === 'Enter') document.getElementById('prompt-ok').click();
	if (e.key === 'Escape') document.getElementById('prompt-cancel').click();
});

document.getElementById('panel-close').addEventListener('click', closePanel);

document.getElementById('panel-name').addEventListener('focus', () => snapshot());
document.getElementById('panel-name').addEventListener('input', function() {
	if (selectedNode) { selectedNode.label = capitalize(this.value); scheduleAutoSave(); }
});

document.getElementById('panel-notes').addEventListener('focus', () => snapshot());
document.getElementById('panel-notes').addEventListener('input', function() {
	if (selectedNode) { selectedNode.notes = this.value; scheduleAutoSave(); }
});

document.getElementById('panel-location').addEventListener('focus', () => snapshot());
document.getElementById('panel-location').addEventListener('input', function() {
	if (selectedNode) { selectedNode.location = this.value; scheduleAutoSave(); }
});

document.getElementById('panel-delete').addEventListener('click', function() {
	if (!selectedNode) return;
	snapshot();
	popNode(selectedNode);
	nodes = nodes.filter(n => n.id !== selectedNode.id);
	edges = edges.filter(e => e.source.id !== selectedNode.id && e.target.id !== selectedNode.id);
	simulation.nodes(nodes);
	simulation.force('link').links(edges);
	simulation.alpha(0.3).restart();
	closePanel();
	scheduleAutoSave();
});

document.getElementById('panel-reorganise').addEventListener('click', reorganise);

document.getElementById('panel-avatar').addEventListener('click', function(e) {
	const picker = document.getElementById('colour-picker');
	picker.style.display = picker.style.display === 'flex' ? 'none' : 'flex';
	picker.style.top = (e.clientY + 10) + 'px';
	picker.style.left = (e.clientX + 10) + 'px';
});

document.querySelectorAll('.colour-swatch').forEach(swatch => {
	swatch.addEventListener('click', function() {
		if (!selectedNode) return;
		selectedNode.colour = this.dataset.colour;
		document.getElementById('panel-avatar').style.background = this.dataset.colour;
		document.getElementById('colour-picker').style.display = 'none';
		draw(); scheduleAutoSave();
	});
});

document.getElementById('search-input').addEventListener('input', function() {
	searchQuery = this.value;
	document.getElementById('search-clear').style.display = searchQuery ? 'inline' : 'none';
	draw();
});

document.getElementById('search-clear').addEventListener('click', clearSearch);

document.getElementById('btn-export').addEventListener('click', async function() {
	const data = JSON.stringify({
		name: currentNetwork?.name,
		nodes: nodes.map(n => ({ id:n.id, label:n.label, x:n.x, y:n.y, colour:n.colour, location:n.location, notes:n.notes, addedAt:n.addedAt })),
		edges: edges.map(e => ({ source:e.source.id, target:e.target.id, type:e.type, strength:e.strength, howMet:e.howMet, since:e.since, notes:e.notes })),
	});
	await window.electron.exportFile(data);
});

document.getElementById('btn-import').addEventListener('click', async function() {
	const raw = await window.electron.importFile();
	if (!raw) return;
	const data = JSON.parse(raw);
	const filename = (data.name || 'imported').toLowerCase().replace(/\s+/g,'-') + '-' + Date.now() + '.json';
	const meta = { filename, name: data.name || 'Imported' };
	window.electron.autoSave(filename, raw);
	openNetworkInTab(data, meta);
});

document.getElementById('btn-constellation').addEventListener('click', function() {
	constellationMode = !constellationMode;
	this.classList.toggle('active', constellationMode);
	draw();
});

document.getElementById('btn-rigid').addEventListener('click', function() {
	rigidMode = !rigidMode;
	this.classList.toggle('active', rigidMode);
	if (rigidMode) {
		nodes.forEach(n => { n.fx = n.x; n.fy = n.y; });
	} else {
		nodes.forEach(n => { n.fx = null; n.fy = null; });
		simulation.alpha(0.3).restart();
	}
});

document.addEventListener('keydown', function(e) {
	// Don't intercept shortcuts while typing in text inputs
	if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') {
		if (e.key === 'Escape') {
			e.target.blur();
			if (e.target.id === 'search-input') clearSearch();
		}
		return;
	}

	const mod = e.metaKey || e.ctrlKey;

	if (mod && e.key === 'z' && !e.shiftKey) {
		e.preventDefault();
		const tab = tabs.find(t => t.id === activeTabId);
		if (!tab || tab.historyIndex <= 0) return;
		tab.historyIndex--;
		restoreSnapshot(tab.history[tab.historyIndex]);
		return;
	}

	if (mod && ((e.key === 'z' && e.shiftKey) || e.key === 'y')) {
		e.preventDefault();
		const tab = tabs.find(t => t.id === activeTabId);
		if (!tab || tab.historyIndex >= tab.history.length - 1) return;
		tab.historyIndex++;
		restoreSnapshot(tab.history[tab.historyIndex]);
		return;
	}

	if (mod && e.key === 'f') {
		e.preventDefault();
		if (document.getElementById('network-view').classList.contains('active')) {
			const si = document.getElementById('search-input');
			si.focus(); si.select();
		}
		return;
	}

	if (e.key === '0') {
		recentreView(); return;
	}

	if (e.key === '+' || e.key === '=') {
		applyZoom(1.15, canvas.width / 2, canvas.height / 2); return;
	}

	if (e.key === '-') {
		applyZoom(1 / 1.15, canvas.width / 2, canvas.height / 2); return;
	}

	if ((e.key === 'Delete' || e.key === 'Backspace') && selectedNodes.size > 0) {
		snapshot();
		nodes = nodes.filter(n => !selectedNodes.has(n.id));
		edges = edges.filter(e => !selectedNodes.has(e.source.id) && !selectedNodes.has(e.target.id));
		selectedNodes.clear();
		simulation.nodes(nodes);
		simulation.force('link').links(edges);
		simulation.alpha(0.3).restart();
		scheduleAutoSave();
		return;
	}

	if (e.key === 'Escape') {
		if (selectedNodes.size > 0) { selectedNodes.clear(); draw(); return; }
		if (searchQuery) { clearSearch(); return; }
		closePanel();
		document.getElementById('colour-picker').style.display = 'none';
	}
});

window.addEventListener('resize', () => {
	resizeCanvas(); // updates canvasRect + rebuilds dotCanvas
	simulation.force('center', forceCenter(canvas.width/2, canvas.height/2));
	simulation.alpha(0.3).restart();
});

document.querySelectorAll('.shape-btn').forEach(btn => {
	btn.addEventListener('click', function() {
		if (!selectedNode) return;
		snapshot();
		selectedNode.shape = this.dataset.shape;
		document.querySelectorAll('.shape-btn').forEach(b => b.classList.toggle('active', b === this));
		draw();
		scheduleAutoSave();
	});
});

document.querySelectorAll('.preset-btn').forEach(btn => {
	btn.addEventListener('click', function() {
		document.getElementById('preset-prompt').style.display = 'none';
		createNewNetwork(pendingNetworkName, this.dataset.preset);
		pendingNetworkName = '';
	});
});

document.getElementById('preset-back').addEventListener('click', () => {
	document.getElementById('preset-prompt').style.display = 'none';
	showNamePrompt();
});

renderTabs();
refreshHomeScreen();