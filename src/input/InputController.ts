import type { AxisInput, ControlInputs } from '../physics/types';

export interface InputControllerCallbacks {
  onReset?: () => void;
  onToggleLegend?: () => void;
  onTogglePortLabels?: () => void;
}

const SIM_CONTROL_CODES = new Set([
  'KeyW',
  'KeyS',
  'KeyA',
  'KeyD',
  'KeyE',
  'KeyQ',
  'KeyO',
  'KeyL',
  'KeyK',
  'Semicolon',
  'KeyI',
  'KeyP',
  'KeyR',
  'KeyH',
  'KeyV',
  'ShiftLeft',
  'ShiftRight'
]);

/**
 * Tracks keyboard state using layout-independent `KeyboardEvent.code` values.
 * Clears active keys on window blur or tab hide so thrusters never stick.
 *
 * Rotation mapping (standard spacecraft frame):
 * - `O` / `L`: Pitch Up / Down
 * - `K` / `Ö` (`Semicolon`): Yaw Left / Right
 * - `I` / `P`: Roll Counter-Clockwise / Clockwise
 */
export class InputController {
  private readonly pressedKeys = new Set<string>();
  private readonly callbacks: InputControllerCallbacks;

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (this.isEditableTarget(event.target)) {
      return;
    }

    if (SIM_CONTROL_CODES.has(event.code)) {
      event.preventDefault();
    }

    if (!event.repeat) {
      if (event.code === 'KeyR') {
        this.callbacks.onReset?.();
        return;
      }
      if (event.code === 'KeyH') {
        this.callbacks.onToggleLegend?.();
        return;
      }
      if (event.code === 'KeyV') {
        this.callbacks.onTogglePortLabels?.();
        return;
      }
    }

    this.pressedKeys.add(event.code);
  };

  private readonly handleKeyUp = (event: KeyboardEvent): void => {
    this.pressedKeys.delete(event.code);
  };

  private readonly handleWindowBlur = (): void => {
    this.pressedKeys.clear();
  };

  private readonly handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.pressedKeys.clear();
    }
  };

  constructor(callbacks: InputControllerCallbacks = {}) {
    this.callbacks = callbacks;

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
  }

  /**
   * Samples the current 6-DOF control axes and precision modifier.
   */
  public getInputs(): ControlInputs {
    return {
      translateX: this.axis('KeyD', 'KeyA'),
      translateY: this.axis('KeyW', 'KeyS'),
      translateZ: this.axis('KeyE', 'KeyQ'),
      pitch: this.axis('KeyO', 'KeyL'),
      yaw: this.axis('KeyK', 'Semicolon'),
      roll: this.axis('KeyI', 'KeyP'),
      precision: this.pressedKeys.has('ShiftLeft') || this.pressedKeys.has('ShiftRight')
    };
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.pressedKeys.clear();
  }

  private axis(positiveCode: string, negativeCode: string): AxisInput {
    const pos = this.pressedKeys.has(positiveCode) ? 1 : 0;
    const neg = this.pressedKeys.has(negativeCode) ? 1 : 0;
    return (pos - neg) as AxisInput;
  }

  private isEditableTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) {
      return false;
    }
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
  }
}
