'use client';

import { Moon, Sparkles, Sun } from 'lucide-react';
import type { AstrologyChart } from '@enxamistas/shared';

const signQualities: Record<string, string> = {
  'Áries': 'iniciativa, coragem e espontaneidade',
  'Touro': 'constância, sensorialidade e busca por segurança',
  'Gêmeos': 'curiosidade, comunicação e versatilidade',
  'Câncer': 'sensibilidade, cuidado e conexão com as próprias raízes',
  'Leão': 'criatividade, generosidade e vontade de se expressar',
  'Virgem': 'atenção aos detalhes, praticidade e desejo de contribuir',
  'Libra': 'diplomacia, senso de equilíbrio e valorização das relações',
  'Escorpião': 'intensidade, profundidade e força para se transformar',
  'Sagitário': 'otimismo, franqueza e vontade de explorar novos horizontes',
  'Capricórnio': 'responsabilidade, persistência e foco em objetivos',
  'Aquário': 'independência, originalidade e interesse pelo coletivo',
  'Peixes': 'empatia, imaginação e receptividade ao que sente ao redor',
};

export function AstrologyChartCard({ chart, title = 'Mapa astral' }: { chart: AstrologyChart; title?: string }) {
  const readings = [
    {
      name: 'Sol',
      sign: chart.sunSign,
      icon: <Sun className="text-amber-300" size={20} />,
      meaning: 'Essência e identidade',
      description: `Sua essência tende a expressar ${signQualities[chart.sunSign] || 'características próprias deste signo'}. Você pode se sentir mais autêntico quando age de acordo com esses traços.`,
    },
    {
      name: 'Lua',
      sign: chart.moonSign,
      icon: <Moon className="text-indigo-300" size={20} />,
      meaning: 'Emoções e necessidades',
      description: `No mundo emocional, ${signQualities[chart.moonSign] || 'as características deste signo'} podem influenciar como você reage às situações, busca acolhimento e cuida de si.`,
    },
    {
      name: 'Ascendente',
      sign: chart.risingSign,
      icon: <Sparkles className="text-royal-gold" size={20} />,
      meaning: 'Primeira impressão e expressão',
      description: chart.risingSign
        ? `Você pode se apresentar ao mundo com ${signQualities[chart.risingSign] || 'características próprias deste signo'}; esse signo também simboliza seu jeito espontâneo de iniciar experiências.`
        : 'O ascendente depende do horário exato de nascimento. Informe esse dado no seu perfil para incluí-lo na leitura.',
    },
  ];

  return (
    <section className="overflow-hidden border border-royal-gold/20 bg-gradient-to-br from-[#211a10] via-graphite to-[#15131a] p-6 shadow-premium sm:p-8">
      <div className="mb-6 flex items-start justify-between gap-4">
        <div>
          <p className="mb-2 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.24em] text-royal-gold"><Sparkles size={14} /> Astrologia</p>
          <h2 className="text-xl font-bold text-white sm:text-2xl">{title}</h2>
          <p className="mt-2 text-xs leading-5 text-white/50">Uma leitura simbólica sobre identidade, emoções e a forma de se expressar.</p>
        </div>
        <Sparkles className="shrink-0 text-royal-gold/60" size={24} />
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        {readings.map((reading) => (
          <article key={reading.name} className="border border-white/10 bg-black/20 p-4 sm:p-5">
            <div className="mb-4 flex items-center gap-3">
              {reading.icon}
              <div>
                <p className="text-[10px] uppercase tracking-widest text-white/40">{reading.meaning}</p>
                <h3 className="mt-1 text-lg font-semibold text-white">{reading.name} em {reading.sign || 'indisponível'}</h3>
              </div>
            </div>
            <p className="text-sm leading-6 text-white/65">{reading.description}</p>
          </article>
        ))}
      </div>
      {!chart.timeKnown && <p className="mt-4 border-t border-white/5 pt-4 text-xs leading-5 text-white/45">Sem o horário de nascimento, o ascendente não pode ser calculado com precisão. A posição da Lua também pode variar ao longo do dia.</p>}
      <p className="mt-4 text-[10px] leading-5 text-white/30">Leitura astrológica simbólica, para entretenimento e autoconhecimento; não substitui aconselhamento profissional.</p>
    </section>
  );
}
