'use client';

import { Moon, Sparkles, Sun } from 'lucide-react';
import type { AstrologyChart } from '@enxamistas/shared';

const planetIcons: Record<string, string> = {
  sun: '☉',
  moon: '☽',
  mercury: '☿',
  venus: '♀',
  mars: '♂',
  jupiter: '♃',
  saturn: '♄',
  uranus: '♅',
  neptune: '♆',
  pluto: '♇',
};

export function AstrologyChartCard({ chart, title = 'Mapa astral' }: { chart: AstrologyChart; title?: string }) {
  return (
    <section className="overflow-hidden border border-royal-gold/20 bg-gradient-to-br from-[#211a10] via-graphite to-[#15131a] p-6 shadow-premium sm:p-8">
      <div className="mb-6 flex items-start justify-between gap-4">
        <div>
          <p className="mb-2 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.24em] text-royal-gold"><Sparkles size={14} /> Astrologia</p>
          <h2 className="text-xl font-bold text-white sm:text-2xl">{title}</h2>
          <p className="mt-2 text-xs leading-5 text-white/50">Posições calculadas astronomicamente a partir dos dados de nascimento.</p>
        </div>
        <Sparkles className="shrink-0 text-royal-gold/60" size={24} />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="border border-white/10 bg-black/20 p-4">
          <Sun className="mb-3 text-amber-300" size={18} />
          <p className="text-[10px] uppercase tracking-widest text-white/40">Sol</p>
          <p className="mt-1 text-lg font-semibold text-white">{chart.sunSign}</p>
        </div>
        <div className="border border-white/10 bg-black/20 p-4">
          <Moon className="mb-3 text-indigo-300" size={18} />
          <p className="text-[10px] uppercase tracking-widest text-white/40">Lua</p>
          <p className="mt-1 text-lg font-semibold text-white">{chart.moonSign}</p>
        </div>
        <div className="border border-white/10 bg-black/20 p-4">
          <Sparkles className="mb-3 text-royal-gold" size={18} />
          <p className="text-[10px] uppercase tracking-widest text-white/40">Ascendente</p>
          <p className="mt-1 text-lg font-semibold text-white">{chart.risingSign || 'Informe a hora'}</p>
        </div>
      </div>

      <div className="mt-6">
        <div className="mb-3 flex items-center justify-between gap-4">
          <h3 className="text-xs font-bold uppercase tracking-[0.18em] text-white/70">Posições planetárias</h3>
          {chart.houseSystem && <span className="text-[10px] text-white/35">Casas: {chart.houseSystem}</span>}
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {chart.placements.map((placement) => (
            <div key={placement.key} className="flex items-center justify-between gap-3 border border-white/5 bg-black/15 px-3 py-2.5">
              <span className="text-sm text-white/65"><span className="mr-2 text-royal-gold">{planetIcons[placement.key] || '•'}</span>{placement.name}</span>
              <span className="text-right text-xs font-medium text-white">{placement.sign}<span className="ml-2 text-white/40">{placement.degree.toFixed(1)}°{placement.house ? ` · Casa ${placement.house}` : ''}</span></span>
            </div>
          ))}
        </div>
      </div>
      {!chart.timeKnown && <p className="mt-4 border-t border-white/5 pt-4 text-xs leading-5 text-white/45">Sem horário de nascimento, o ascendente e as casas não são exibidos. A posição da Lua também pode variar ao longo do dia.</p>}
      <p className="mt-4 text-[10px] leading-5 text-white/30">Leitura simbólica para entretenimento e autoconhecimento; não substitui aconselhamento profissional.</p>
    </section>
  );
}
