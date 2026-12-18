import { PlaceMark } from "../../components/StickyPaper";
import { StickyComposer } from "../../features/reviews/StickyComposer";

/** 押した場所。x、y は場所を選んだ面の左上からのpx、viewport はその面の大きさ */
export interface Spot {
  x: number;
  y: number;
  viewport: [number, number];
  shot: Blob | null;
}

export interface PinFormProps {
  spot: Spot;
  n: number;
  busy: boolean;
  error: string | null;
  onSave: (comment: string) => Promise<void>;
  onCancel: () => void;
}

/** 押した場所に印を立て、そのすぐ横に黄色い付箋を出す（Figmaのコメントと同じ） */
export function PinForm({ spot, ...props }: PinFormProps) {
  // 下の方を押したときは、枠からはみ出さないよう上に出す
  const below = spot.y < spot.viewport[1] / 2;
  return (
    <>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -translate-x-1/2 -translate-y-full"
        style={{ left: spot.x, top: spot.y }}
      >
        <PlaceMark n={props.n} />
      </span>
      <div
        className="absolute"
        style={{
          left: `clamp(0.5rem, ${spot.x + 18}px, max(0.5rem, calc(100% - 18.5rem)))`,
          ...(below ? { top: spot.y - 20 } : { bottom: spot.viewport[1] - spot.y }),
        }}
      >
        <StickyComposer {...props} />
      </div>
    </>
  );
}
