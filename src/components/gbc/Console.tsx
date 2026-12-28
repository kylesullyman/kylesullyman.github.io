/**
 * Assembles the full console: shell, internals, LCD and all controls.
 */

import { useCallback, useEffect, useState } from 'react';
import { useThree } from '@react-three/fiber';

import { BODY, FACE_BUTTONS, PALETTE, PILL_BUTTONS } from './spec';
import type { GbcInput } from './input';
import type { useScreen } from './screen/useScreen';
import { Internals, Labels, ScreenAssembly, Shell } from './parts/Shell';
import { Dpad } from './parts/Dpad';
import {
  IrPort,
  PillButton,
  PowerLed,
  PowerSwitch,
  RoundButton,
  Speaker,
  VolumeWheel,
} from './parts/Controls';

export interface ConsoleProps {
  input: GbcInput;
  screen: ReturnType<typeof useScreen>;
  /** Powers the LED and sets the switch position. */
  on?: boolean;
  /** A drag is in progress; shows a grabbing cursor over the whole model. */
  dragging?: boolean;
}

export function Console({ input, screen, on = true, dragging = false }: ConsoleProps) {
  const gl = useThree((state) => state.gl);
  const [hoverCount, setHoverCount] = useState(0);
  const [screenHover, setScreenHover] = useState(false);

  // Each control reports hover; any > 0 means show the pointer cursor.
  const onHoverChange = useCallback((hovered: boolean) => {
    setHoverCount((count) => Math.max(0, count + (hovered ? 1 : -1)));
  }, []);

  // The canvas has its own `cursor: grab`, so styling body cannot change the
  // cursor over the LCD. Use the arrow on menu rows, retain the hand on the
  // physical controls, and restore the canvas's grab cursor elsewhere.
  useEffect(() => {
    const canvas = gl.domElement;
    canvas.style.cursor = dragging ? 'grabbing' : screenHover ? 'default' : hoverCount > 0 ? 'pointer' : '';
    return () => {
      canvas.style.cursor = '';
    };
  }, [gl, screenHover, hoverCount, dragging]);

  // Controls seat inside their cutouts, with the caps just proud of the face.
  const faceZ = BODY.front - 0.35;

  return (
    <group>
      <Shell />
      <Internals />
      <ScreenAssembly screen={screen} onHoverChange={setScreenHover} dragging={dragging} />
      <Labels />

      {/* Seated so the cross sits ~0.5mm proud of the shell face, like the
          real pad. Dpad applies this once, on its outer group. */}
      <Dpad input={input} z={faceZ + 0.27} onHoverChange={onHoverChange} />

      <RoundButton
        input={input}
        button="b"
        x={FACE_BUTTONS.b.x}
        y={FACE_BUTTONS.b.y}
        z={faceZ}
        onHoverChange={onHoverChange}
      />
      <RoundButton
        input={input}
        button="a"
        x={FACE_BUTTONS.a.x}
        y={FACE_BUTTONS.a.y}
        z={faceZ}
        onHoverChange={onHoverChange}
      />

      <PillButton
        input={input}
        button="select"
        x={PILL_BUTTONS.select.x}
        y={PILL_BUTTONS.select.y}
        z={faceZ}
        onHoverChange={onHoverChange}
      />
      <PillButton
        input={input}
        button="start"
        x={PILL_BUTTONS.start.x}
        y={PILL_BUTTONS.start.y}
        z={faceZ}
        onHoverChange={onHoverChange}
      />

      <Speaker z={faceZ} />
      <PowerLed z={faceZ} on={on} />
      <PowerSwitch on={on} />
      <VolumeWheel />
      <IrPort />

      {/* Soft red bounce under the unit, selling the translucency. */}
      <pointLight
        position={[0, -BODY.height * 0.3, BODY.front + 6]}
        color={PALETTE.shellAttenuation}
        intensity={0.5}
        distance={28}
      />
    </group>
  );
}
