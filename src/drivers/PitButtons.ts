/**
 * The player's two pit buttons: P asks the team to get the box ready this lap (pressed again: cancelled),
 * L switches the pit limiter on and off. Their state goes into the car's input (CarInput.pit, .limiter).
 */
export class PitButtons {
  pit = false;
  limiter = false;

  constructor(target: Window) {
    target.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if (e.code === 'KeyP') this.pit = !this.pit;
      else if (e.code === 'KeyL') this.limiter = !this.limiter;
    });
  }
}
