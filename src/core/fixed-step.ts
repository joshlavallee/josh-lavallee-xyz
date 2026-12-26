/** Runs physics at a constant rate whatever the display rate, and drops backlog instead of spiralling. */
export class FixedStep {
  private accumulator = 0
  constructor(readonly step: number, private readonly maximumSteps = 5) {}

  advance(delta: number, simulate: (step: number) => void) {
    this.accumulator = Math.min(this.accumulator + delta, this.step * this.maximumSteps)
    while (this.accumulator >= this.step - 1e-9) {
      simulate(this.step)
      this.accumulator -= this.step
    }
  }
}
