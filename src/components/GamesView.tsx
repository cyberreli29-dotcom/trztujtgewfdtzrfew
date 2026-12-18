import { useMemo } from 'react';
import { Gamepad2, Play, Trophy } from 'lucide-react';
import { GAME_ART_ASSETS } from '../game/gameTypes';
import { SNAKE_ART_ASSETS } from '../game/snakeSprites';
import type { TestItem } from '../types';

interface GamesViewProps {
  tests: TestItem[];
  onLaunchGame: (unitId?: string, openLeaderboard?: boolean) => void;
  onLaunchSnake: (autoStart?: boolean) => void;
}

function resolveUnitButtonLabel(test: TestItem): string {
  switch (test.id) {
    case 'anatomie-knochen-1':
      return 'Knochen spielen';
    case 'anatomie-bindegewebe-2':
      return 'Bindegewebe spielen';
    case 'anatomie-gefaesssystem-3':
      return 'Gefäßsystem spielen';
    case 'anatomie-herz-4':
      return 'Herz spielen';
    case 'physik-schwingungen-1':
      return 'Physik spielen';
    case 'mathe-trigonometrie-1':
      return 'Trigonometrie spielen';
    default:
      return test.title;
  }
}

export function GamesView({
  tests,
  onLaunchGame,
  onLaunchSnake,
}: GamesViewProps) {
  const playableUnits = useMemo(
    () => tests.filter((t) => Boolean(t.unit && t.unit.practiceTests.length > 0)),
    [tests]
  );

  return (
    <section aria-label="Lernspiele" className="space-y-5 sm:space-y-6">
      <div className="bg-gradient-to-br from-[#0b2545] via-[#0d9488] to-[#16a34a] text-white p-5 sm:p-7 rounded-2xl sm:rounded-3xl shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-emerald-200 mb-1">
            Klasse 3BT1 · Spielerisch Lernen
          </p>
          <h2 className="font-display text-xl sm:text-2xl font-bold mb-1.5 text-balance">
            Spiele &amp; Quiz-Challenges
          </h2>
          <p className="text-xs sm:text-sm text-white/90 max-w-2xl leading-relaxed">
            Klicke direkt auf eines der Spielbilder, um sofort loszulegen — sammle
            Punkte und beantworte echte Prüfungsfragen aus deinen Unterrichtsfächern.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onLaunchGame('all', true)}
          className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-white hover:bg-amber-50 text-[#0b2545] text-xs sm:text-sm font-bold shadow-sm cursor-pointer shrink-0 self-start sm:self-center transition-colors"
        >
          <Trophy className="w-4 h-4 text-amber-500" />
          <span>Bio-Flug Bestenliste</span>
        </button>
      </div>

      {/* 1. 3BT1 Lab-Snake · Erlenmeyer-Quiz (klickbares Vollbild-Banner) */}
      <article
        id="snake-game-launcher"
        className="bg-white rounded-3xl border border-[#d8e6df] shadow-sm overflow-hidden"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <button
            type="button"
            id="launch-snake-btn"
            onClick={() => onLaunchSnake(true)}
            aria-label="3BT1 Lab-Snake direkt starten"
            className="lg:col-span-7 relative block w-full bg-[#ccf4e9] overflow-hidden group cursor-pointer text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-[#0d9488]/45"
          >
            {/* 16:9 Wide Banner for Tablet/Desktop (exact 1376x768 proportion, zero stretch or crop) */}
            <img
              src={SNAKE_ART_ASSETS.bannerWide}
              alt="3BT1 Bio-Snake – Spiel starten"
              className="hidden sm:block w-full aspect-[16/9] object-cover object-center group-hover:scale-[1.02] transition-transform duration-300"
            />
            {/* 1:1 Square Banner for Mobile Portrait */}
            <img
              src={SNAKE_ART_ASSETS.bannerSquare}
              alt="3BT1 Bio-Snake – Spiel starten"
              className="block sm:hidden w-full aspect-square object-cover object-center group-hover:scale-[1.02] transition-transform duration-300"
            />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#0b2545]/75 via-[#0b2545]/25 to-transparent" />
            <div className="pointer-events-none absolute bottom-3 left-4 right-4 flex items-center justify-between gap-2 text-white">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0b2545]/85 text-emerald-300 text-xs font-bold">
                <Gamepad2 className="w-3.5 h-3.5" />
                Bio-Labor Snake
              </span>
              <span className="inline-flex items-center gap-1.5 text-xs font-bold bg-[#0d9488] px-3 py-1 rounded-lg shadow">
                <Play className="w-3.5 h-3.5 fill-current" />
                Jetzt spielen
              </span>
            </div>
          </button>

          <div className="lg:col-span-5 p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-[#0d9488] uppercase tracking-wider">
                <span>12×12 Laborfeld</span>
                <span aria-hidden="true">·</span>
                <span>Alle 5 Kolben eine Frage</span>
              </div>
              <h3 className="font-display text-xl sm:text-2xl font-bold text-[#0b2545] leading-tight">
                3BT1 Lab-Snake · Erlenmeyer-Quiz
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                Klicke direkt auf das Spielbild links und steuere deine Schlange mit{' '}
                <strong>W / A / S / D</strong> oder den Pfeiltasten. Schnapp dir die
                Erlenmeyer-Kolben und meistere jede Wissensfrage im Countdown-Tempo.
              </p>
            </div>

            <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
              <span className="text-xs font-semibold text-slate-500">
                Steuerung: W / A / S / D · Wischen &amp; Steuerkreuz am Handy
              </span>
              <button
                type="button"
                onClick={() => onLaunchSnake(true)}
                className="inline-flex items-center gap-2 px-4 min-h-[44px] rounded-xl bg-[#0b2545] hover:bg-[#133868] text-white text-xs sm:text-sm font-bold cursor-pointer transition-colors"
              >
                <Play className="w-4 h-4 fill-current text-emerald-300" />
                <span>Direkt loslegen</span>
              </button>
            </div>
          </div>
        </div>
      </article>

      {/* 2. 3BT1 Bio-Flug · Schirmflug-Quiz (klickbares Vollbild-Banner + Themenwahl) */}
      <article
        id="biofly-game-launcher"
        className="bg-white rounded-3xl border border-[#d8e6df] shadow-sm overflow-hidden"
      >
        <button
          type="button"
          id="launch-biofly-btn"
          onClick={() => onLaunchGame('all')}
          aria-label="3BT1 Bio-Flug Lernspiel direkt öffnen"
          className="relative block w-full bg-gradient-to-r from-[#00b5fb] to-[#00d2be] overflow-hidden group cursor-pointer text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-[#0d9488]/40"
        >
          {/* Wide Banner Icon for Tablet/Desktop (4:1 aspect ratio, zero stretch) */}
          <img
            src={GAME_ART_ASSETS.iconBannerWide}
            alt="3BT1 Bio-Flug Lernspiel Banner"
            className="hidden sm:block w-full aspect-[4/1] object-cover object-center group-hover:scale-[1.015] transition-transform duration-300"
          />
          {/* Square Icon for Mobile Portrait */}
          <img
            src={GAME_ART_ASSETS.iconSquare}
            alt="3BT1 Bio-Flug Lernspiel Icon"
            className="block sm:hidden w-full aspect-square max-h-[300px] object-contain mx-auto group-hover:scale-[1.02] transition-transform duration-300"
          />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#0b2545]/75 via-[#0b2545]/25 to-transparent" />
          <div className="pointer-events-none absolute bottom-3 left-4 right-4 flex items-center justify-between gap-2 text-white">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0b2545]/85 text-emerald-300 text-xs font-bold">
              <Gamepad2 className="w-3.5 h-3.5" />
              Interaktives Lernspiel
            </span>
            <span className="inline-flex items-center gap-1.5 text-xs font-bold bg-[#0d9488] px-3 py-1 rounded-lg shadow">
              <Play className="w-3.5 h-3.5 fill-current" />
              Jetzt spielen
            </span>
          </div>
        </button>

        <div className="p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <img
              src={GAME_ART_ASSETS.iconSquare}
              alt="Bio-Flug App-Icon"
              className="hidden sm:block w-14 h-14 rounded-2xl object-cover border border-[#d8e6df] shadow-xs shrink-0"
            />
            <div>
              <h3 className="font-display text-xl sm:text-2xl font-bold text-[#0b2545] leading-tight">
                3BT1 Bio-Flug · Schirmflug-Quiz
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed max-w-2xl">
                Schwebe mit dem 3BT1-Maskottchen durch Vögel, Viren &amp; Gaswolken und
                löse an jedem Wissens-Strang eine Prüfungsfrage der gewählten Untereinheit.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:max-w-[56%] lg:justify-end">
            {playableUnits.map((u) => (
              <button
                key={`game-unit-${u.id}`}
                type="button"
                onClick={() => onLaunchGame(u.id)}
                className="inline-flex items-center gap-1.5 px-3 min-h-[44px] sm:min-h-[40px] rounded-xl border border-slate-200 bg-slate-50 hover:bg-emerald-50 hover:border-[#0d9488] text-xs font-bold text-[#0b2545] cursor-pointer transition-colors"
              >
                <Gamepad2 className="w-3.5 h-3.5 text-[#0d9488]" />
                <span>{resolveUnitButtonLabel(u)}</span>
              </button>
            ))}
            <button
              type="button"
              onClick={() => onLaunchGame('all', true)}
              className="inline-flex items-center gap-1.5 px-3.5 min-h-[44px] rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs sm:text-sm font-bold cursor-pointer transition-colors"
            >
              <Trophy className="w-4 h-4 text-amber-600" />
              <span>Bestenliste</span>
            </button>
            <button
              type="button"
              onClick={() => onLaunchGame('all')}
              className="inline-flex items-center gap-2 px-4 min-h-[44px] rounded-xl bg-[#0d9488] hover:bg-[#0f766e] text-white text-xs sm:text-sm font-bold cursor-pointer transition-colors"
            >
              <Gamepad2 className="w-4 h-4" />
              <span>Spiel öffnen</span>
            </button>
          </div>
        </div>
      </article>
    </section>
  );
}
