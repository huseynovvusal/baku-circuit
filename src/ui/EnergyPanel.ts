import type { AidState } from '@/sim/DriverAids';
import { socShare } from '@/sim/Energy';
import './energy.css';

/** Battery bar steps: the bar moves in whole percent. */
const STEPS = 100;
/** Below this charge the bar turns amber. */
const LOW = 0.2;

/** What the Overtake lamp shows: nothing, earned (usable from the activation line), ready, in use. */
export type OvertakeLamp = 'off' | 'earned' | 'ready' | 'on';

/** The Overtake lamp for a car's aid state. */
export function overtakeLamp(a: AidState): OvertakeLamp {
  const ot = a.overtake;
  if (ot.active) return 'on';
  if (ot.phase === 'ready' && ot.energy > 0) return 'ready';
  if (ot.phase === 'earned') return 'earned';
  return 'off';
}

/** Battery flow for the bar's colour: recovering, deploying or neither. */
export function batteryFlow(a: AidState): 'harvest' | 'deploy' | 'idle' {
  const e = a.energy;
  if (e.harvested > e.deployed && e.harvested > 0) return 'harvest';
  return e.deployed > 0 ? 'deploy' : 'idle';
}

/**
 * The 2026 aids row of the onboard graphic, after the broadcast one: battery charge as a bar with the percent
 * (blue while recovering, amber when low), the Straight Mode lamp (lit while the flaps are open) and the
 * Overtake lamp (outlined when earned or ready, filled in use). Written only when something changes.
 */
export class EnergyPanel {
  readonly root = document.createElement('div');
  private readonly fill = document.createElement('i');
  private readonly percent = document.createElement('b');
  private readonly straight = document.createElement('span');
  private readonly overtake = document.createElement('span');
  private shown = { soc: -1, flow: '', low: false, straight: false, lamp: '' };

  constructor(parent: HTMLElement) {
    this.root.className = 'energy-row';
    const battery = document.createElement('div');
    battery.className = 'en-battery';
    const label = document.createElement('span');
    label.className = 'en-label';
    label.textContent = 'BATAREYA';
    const bar = document.createElement('div');
    bar.className = 'en-bar';
    this.fill.className = 'en-fill';
    bar.append(this.fill);
    battery.append(label, bar, this.percent);
    this.straight.className = 'en-lamp sm';
    this.straight.textContent = 'DÜZ REJİM';
    this.overtake.className = 'en-lamp ot off';
    this.overtake.textContent = 'ÖTMƏ';
    this.root.append(battery, this.straight, this.overtake);
    parent.append(this.root);
  }

  update(a: AidState): void {
    const s = this.shown;
    const share = socShare(a.energy);
    const soc = Math.round(share * STEPS);
    if (soc !== s.soc) {
      s.soc = soc;
      this.fill.style.transform = `scaleX(${String(soc / STEPS)})`;
      this.percent.textContent = `${String(soc)}%`;
    }
    const flow = batteryFlow(a);
    const low = share < LOW;
    if (flow !== s.flow || low !== s.low) {
      s.flow = flow;
      s.low = low;
      this.fill.className = `en-fill ${flow}${low ? ' low' : ''}`;
    }
    const open = a.flaps.open;
    if (open !== s.straight) this.straight.classList.toggle('on', (s.straight = open));
    const lamp = overtakeLamp(a);
    if (lamp !== s.lamp) {
      s.lamp = lamp;
      this.overtake.className = `en-lamp ot ${lamp}`;
    }
  }
}
