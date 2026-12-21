import { Aperture, ChevronDown, Focus, Frame, Scan, Sun, type LucideIcon } from 'lucide-react';
import type { Kind, Shot, Template, Visual } from './presets';
import { ClipAction } from './StudioClips';
import { previewRoot, clipUrl } from './presets';

export const modeCopy = {
  产品图: {
    title: '制作产品图',
    placeholder: '描述商品外观和卖点，例如保留玻璃瓶轮廓，拍清粉体的细腻质感…',
    submit: '编辑方案',
    file: '上传产品图',
  },
  场景图: {
    title: '搭建商品场景',
    placeholder: '商品放在哪里？描述环境、道具与光线，例如靠窗的研发台，玻璃器皿作陪衬…',
    submit: '编辑方案',
    file: '上传场景成品图',
  },
  短视频: {
    title: '编排产品短片',
    placeholder: '描述希望买家看到的过程，例如沿输送线跟拍，切到瓶盖特写，再拉远展示整排成品…',
    submit: '查看分镜',
    file: '导入成片',
  },
};

const fields: Record<string, [LucideIcon, string, string]> = {
  背景: [Sun, '背景', '模板背景'],
  视角: [Scan, '视角', '模板视角'],
  景深: [Aperture, '景深', '模板景深'],
  输出: [Frame, '画幅', '自动画幅'],
};
export function PhotoControls({
  kind,
  options,
  visual,
  change,
}: {
  kind: Kind;
  options: Record<string, string[]>;
  visual: Visual;
  change: (visual: Visual) => void;
}) {
  function update(key: string, value: string) {
    const next = { ...visual };
    if (value) next[key] = value;
    else delete next[key];
    change(next);
  }
  return (
    <div className="photo-controls" role="group" aria-label={kind + '画面设置'}>
      {Object.entries(options).map(([key, values]) => {
        const value = visual[key] || '';
        if (key === '构图')
          return (
            <div key={key} className="scene-positions" role="group" aria-label="主体位置">
              <button
                type="button"
                title="跟随模板构图"
                aria-pressed={!value}
                onClick={() => update(key, '')}
              >
                自动
              </button>
              {values.map((v, i) => (
                <button
                  type="button"
                  key={v}
                  title={v}
                  aria-label={v}
                  aria-pressed={value === v}
                  onClick={() => update(key, value === v ? '' : v)}
                >
                  {['左', '中', '右'][i]}
                </button>
              ))}
            </div>
          );
        const [Icon, label, empty] = fields[key];
        return (
          <label key={key} className="photo-option">
            <Icon size={15} />
            <span>{value ? value.split(' · ')[0] : empty}</span>
            <ChevronDown size={13} />
            <select
              aria-label={kind + label}
              value={value}
              onChange={(e) => update(key, e.target.value)}
            >
              <option value="">{key === '输出' ? '跟随渠道与模板' : '使用模板' + label}</option>
              {values.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
        );
      })}
    </div>
  );
}

const times = ['0–2 秒', '2–5 秒', '5–8 秒'];
const phases = ['开场', '特写', '收尾'];
export function VideoTrack({
  item,
  example,
  shots,
  edit,
}: {
  item: Template;
  example: boolean;
  shots: Shot[] | null;
  edit: (index: number) => void;
}) {
  const url = item.clip ? clipUrl(item.clip) : previewRoot + item.base + '.mp4';
  const angles = item.parameters['镜头'].split(' → ');
  const duration = item.clip?.seconds || 8;
  return (
    <div className="director-track">
      <div className="track-head">
        <span>
          <Focus size={15} />
          {example && '示例 · '}
          {item.title}
          <small>8 秒分镜 · 9:16</small>
        </span>
        <ClipAction base={item.base} label={item.clip ? '更换实拍' : '换成实拍'} />
      </div>
      <div className="track-cells" role="group" aria-label="编辑短视频分镜">
        {times.map((time, i) => (
          <button
            type="button"
            key={time}
            onClick={() => edit(i)}
            aria-label={'编辑' + phases[i] + '分镜'}
            title={shots?.[i].scene || item.scenes?.[i]}
          >
            <video
              muted
              playsInline
              preload="metadata"
              aria-hidden
              key={url}
              src={url + '#t=' + (duration * [0.12, 0.45, 0.8][i]).toFixed(2)}
            />
            <span>
              <small>{time}</small>
              <b>{shots?.[i].camera || angles[i] || phases[i]}</b>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
