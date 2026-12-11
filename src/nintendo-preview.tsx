import {createRoot} from 'react-dom/client';
import {NintendoMonthlyHeatmap} from './components/nintendo-monthly-heatmap';
import './nintendo-preview.css';

const previewToday = '2026-12-08';
const previewActivity = [
  { date: '2026-11-04', minutes: 30 },
  { date: '2026-11-09', minutes: 65 },
  { date: '2026-11-14', minutes: 115 },
  { date: '2026-11-21', minutes: 45 },
  { date: '2026-11-26', minutes: 180 },
  { date: '2026-12-02', minutes: 30 },
  { date: '2026-12-03', minutes: 75 },
  { date: '2026-12-04', minutes: 120 },
  { date: '2026-12-05', minutes: 180 }
];
function dateRange(prefix: string, count: number): string[] {
  return Array.from({ length: count }, (_, index) => prefix + String(index + 1).padStart(2, '0'));
}
const previewCoverage = [
  ...dateRange('2026-11-', 30),
  ...dateRange('2026-12-', 8)
];

function NintendoPreview() {
  return <main className="nintendo-preview">
    <div className="nintendo-preview-topbar">
      <span><strong>XBOX Playlog</strong><span className="slash">/</span>游戏详情</span>
      <span className="preview-tag">交互预览 · 示例数据</span>
    </div>
    <article className="nintendo-preview-detail">
      <div className="nintendo-preview-cover">
        <span>THE LEGEND OF ZELDA</span>
        <strong>TEARS OF<br/>THE KINGDOM</strong>
      </div>
      <div className="nintendo-preview-title-row">
        <h1>塞尔达传说：王国之泪</h1>
        <span className="nintendo-preview-platform"><i/>Nintendo Switch</span>
      </div>
      <div className="nintendo-preview-stats">
        <strong className="nintendo-preview-total">198.2 h</strong>
        <span>首次游玩 <b>2023.05.11</b></span>
        <span>最后游玩 <b>2026.12.05</b></span>
      </div>
      <NintendoMonthlyHeatmap
        activity={previewActivity}
        coverageDates={previewCoverage}
        initialMonth="2026-12"
        today={previewToday}
      />
    </article>
  </main>;
}

createRoot(document.getElementById('nintendo-preview-root')!).render(<NintendoPreview/>);
