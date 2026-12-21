import {
  Aperture,
  Boxes,
  Factory,
  FlaskConical,
  Focus,
  Microscope,
  Orbit,
  PackageOpen,
  Snowflake,
  Sun,
  type LucideIcon,
} from 'lucide-react';
import type { Kind } from './presets';

export type Idea = { label: string; base: string; icon: LucideIcon; text: string };
const ideas: Record<Kind, Idea[]> = {
  产品图: [
    {
      label: '拍清整瓶',
      base: 'powder',
      icon: Aperture,
      text: '给采购商看完整包装。正面平视，拍清瓶盖、瓶肩和瓶底的轮廓，用通透的浅色背景衬托原料本色。',
    },
    {
      label: '看粉体质感',
      base: 'copper',
      icon: Focus,
      text: '靠近瓶底，用一束柔和的侧光照出粉体的颗粒和层次，保留原料本来的颜色和形态。',
    },
    {
      label: '加点柔光',
      base: 'pearl',
      icon: Sun,
      text: '做一张温柔的新品主图。让柔和的花影落在浅色背景上，瓶身边缘保持清晰，主体周围留白。',
    },
    {
      label: '排一组样品',
      base: 'range',
      icon: Boxes,
      text: '把同款样品错落陈列，前排主瓶完整入镜，后排轻微虚化。保持瓶型和包装比例一致。',
    },
  ],
  场景图: [
    {
      label: '放到研发台',
      base: 'lab',
      icon: FlaskConical,
      text: '把样品放在明亮整洁的研发台前，背景的玻璃器皿轻轻虚化，焦点落在瓶内原料上。',
    },
    {
      label: '打开寄样盒',
      base: 'kit',
      icon: PackageOpen,
      text: '从客户收到样品的视角，拍下寄样盒打开的瞬间。俯拍整齐的内衬、独立瓶位和完整瓶身。',
    },
    {
      label: '走进车间',
      base: 'cleanroom',
      icon: Factory,
      text: '以洁净车间为背景，让整列小瓶沿着不锈钢导轨延伸。用玻璃隔挡和明亮顶光表现空间纵深。',
    },
    {
      label: '看看冻干舱',
      base: 'chamber',
      icon: Snowflake,
      text: '透过设备观察窗，拍一排排列整齐的冻干瓶。冷白色灯光勾勒瓶肩，前排粉体清晰可见。',
    },
  ],
  短视频: [
    {
      label: '跟拍小瓶封盖',
      base: 'vial-line',
      icon: Factory,
      text: '拍一段 8 秒车间短片。沿整洁的输送线跟拍小瓶，切近景看封盖机构落下和抬起，最后跟着封好的小瓶离开工位。',
    },
    {
      label: '看冻干变化',
      base: 'vial-freeze',
      icon: Snowflake,
      text: '用 8 秒延时画面演示冻干外观变化。从舱内成排的小瓶推近，聚焦瓶底霜纹和疏松的粉体，最后定格在成品上。',
    },
    {
      label: '放大颗粒',
      base: 'vial-copper',
      icon: Microscope,
      text: '用 8 秒拍一段原料微距。沿玻璃瓶身缓慢下移，侧光掠过粉体表面，再慢慢拉远，呈现完整包装。',
    },
    {
      label: '环拍样品',
      base: 'vial-series',
      icon: Orbit,
      text: '做一段 8 秒样品展示。先看整组陈列，镜头低角度绕过前排瓶身，最后停在主瓶，给后期文案留出空间。',
    },
  ],
};

export function StudioIdeas({
  kind,
  selected,
  pick,
}: {
  kind: Kind;
  selected?: string;
  pick: (item: Idea) => void;
}) {
  return (
    <div className="idea-buttons" role="group" aria-label={kind + '创作灵感'}>
      {ideas[kind].map(({ icon: Icon, ...idea }, i) => (
        <button
          key={idea.base}
          type="button"
          aria-pressed={selected === idea.base}
          className={'idea-chip idea-' + i}
          onClick={() => pick(ideas[kind][i])}
          title={idea.text}
        >
          <span>
            <Icon aria-hidden size={16} strokeWidth={1.8} />
            {idea.label}
          </span>
        </button>
      ))}
    </div>
  );
}
