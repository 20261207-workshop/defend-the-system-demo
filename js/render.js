import { CANVAS, STAGES } from './config.js';
import { t } from './i18n.js';

const FONT = "Chakra, 'Hiragino Sans', 'Yu Gothic UI', Meiryo, sans-serif";
const MOBILE = [
  [45, 54], [135, 54], [225, 54], [315, 54],
  [315, 160], [225, 160], [135, 160], [45, 160],
  [45, 266], [135, 266], [225, 266],
];

export function createRenderer(canvas, game, fx, ui) {
  const ctx = canvas.getContext('2d');
  let dpr = 1, width = CANVAS.width, height = CANVAS.height, mobile = false;
  let positions = STAGES.map(({ x, y }) => ({ x, y }));

  function resize() {
    mobile = window.matchMedia('(max-width: 620px)').matches;
    width = mobile ? 360 : CANVAS.width;
    height = mobile ? 320 : CANVAS.height;
    positions = mobile ? MOBILE.map(([x, y]) => ({ x, y })) : STAGES.map(({ x, y }) => ({ x, y }));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = width * dpr;
    canvas.height = height * dpr;
  }

  function rounded(x, y, w, h, radius) {
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }

  function drawPath() {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    positions.forEach((point, index) => {
      if (index === 0) ctx.moveTo(point.x, point.y);
      else ctx.lineTo(point.x, point.y);
    });
    ctx.strokeStyle = '#29434a';
    ctx.lineWidth = mobile ? 9 : 12;
    ctx.stroke();
    ctx.strokeStyle = '#557d78';
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 9]);
    ctx.stroke();
    ctx.setLineDash([]);

    if (!mobile) {
      ctx.font = `12px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#9cb8b2';
      ctx.fillText(t('sourceZone'), 20, 32);
      ctx.fillText(t('buildZone'), 560, 216);
      ctx.fillText(t('deliveryZone'), 20, 352);
    }
  }

  function drawStages() {
    const nodeWidth = mobile ? 76 : 126;
    const nodeHeight = mobile ? 42 : 52;
    STAGES.forEach((stage, index) => {
      const { x, y } = positions[index];
      const defenses = game.defenses.filter((item) => item.stage === stage.id);
      const selected = ui.selectedStage === stage.id && game.status === 'playing';
      rounded(x - nodeWidth / 2, y - nodeHeight / 2, nodeWidth, nodeHeight, 7);
      ctx.fillStyle = defenses.length ? '#1d403d' : '#122731';
      ctx.strokeStyle = selected ? '#ffd18a' : defenses.length ? '#75d9bd' : '#49656a';
      ctx.lineWidth = selected ? 2 : 1;
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#dcefe8';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `600 ${mobile ? 11 : 14}px ${FONT}`;
      ctx.fillText(t(stage.label), x, y, nodeWidth - 10);
      if (defenses.length) {
        ctx.fillStyle = '#79e2c6';
        ctx.font = `bold ${mobile ? 10 : 11}px ${FONT}`;
        ctx.textAlign = 'right';
        ctx.fillText(`+${defenses.length}`, x + nodeWidth / 2 - 5, y - nodeHeight / 2 + 8);
      }
    });
    ctx.textBaseline = 'alphabetic';
  }

  function drawJobs(time) {
    for (const job of game.jobs) {
      const index = Math.min(STAGES.length - 1, Math.floor(job.position));
      const next = Math.min(STAGES.length - 1, index + 1);
      const fraction = job.position - index;
      const from = positions[index], to = positions[next];
      const x = from.x + (to.x - from.x) * fraction;
      const y = from.y + (to.y - from.y) * fraction - (mobile ? 20 : 26) - (job.id % 2) * 5;
      const held = job.state === 'held' || job.state === 'repairing';
      const safe = !job.issue || job.issue === 'debt';
      const color = held ? '#ffaaa1' : safe ? '#78e2c6' : '#ffd18a';
      const radius = mobile ? 8 : 10;
      ctx.save();
      ctx.shadowColor = color;
      ctx.shadowBlur = ui.reduced ? 0 : 7 + Math.sin(time * 3) * 2;
      ctx.fillStyle = color;
      ctx.beginPath();
      if (held) ctx.rect(x - radius, y - radius, radius * 2, radius * 2);
      else if (safe) ctx.arc(x, y, radius, 0, Math.PI * 2);
      else {
        ctx.moveTo(x, y - radius - 2);
        ctx.lineTo(x + radius + 2, y);
        ctx.lineTo(x, y + radius + 2);
        ctx.lineTo(x - radius - 2, y);
        ctx.closePath();
      }
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#08231d';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `bold ${mobile ? 9 : 11}px ${FONT}`;
      ctx.fillText(held ? 'Ⅱ' : safe ? '✓' : '!', x, y);
    }
    ctx.textBaseline = 'alphabetic';
  }

  function draw(time) {
    void fx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0a171f';
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = '#132c34';
    ctx.lineWidth = 1;
    for (let x = 20; x < width; x += 40) {
      for (let y = 20; y < height; y += 40) {
        ctx.beginPath();
        ctx.arc(x, y, 1, 0, Math.PI * 2);
        ctx.fillStyle = '#274047';
        ctx.fill();
      }
    }
    drawPath();
    drawStages();
    drawJobs(time);
    if (ui.paused && game.status === 'playing') {
      ctx.fillStyle = 'rgba(5, 15, 20, .7)';
      ctx.fillRect(0, 0, width, height);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f1fff8';
      ctx.font = `600 ${mobile ? 20 : 25}px ${FONT}`;
      ctx.fillText(t('paused'), width / 2, height / 2 - 4);
      ctx.fillStyle = '#b5cdc5';
      ctx.font = `${mobile ? 10 : 13}px ${FONT}`;
      ctx.fillText(t('pausedHint'), width / 2, height / 2 + 22);
    }
  }

  function stageAt(clientX, clientY) {
    const bounds = canvas.getBoundingClientRect();
    const x = (clientX - bounds.left) * width / bounds.width;
    const y = (clientY - bounds.top) * height / bounds.height;
    const halfWidth = mobile ? 38 : 63;
    const halfHeight = mobile ? 21 : 26;
    const index = positions.findIndex((point) => Math.abs(point.x - x) <= halfWidth && Math.abs(point.y - y) <= halfHeight);
    return index < 0 ? null : STAGES[index].id;
  }

  resize();
  return { resize, draw, stageAt };
}
