export interface BrandConfig { name: string; tagline: string; storagePrefix: string; }
export const brand: BrandConfig = { name: process.env.NEXT_PUBLIC_APP_NAME || 'AIGC素材工厂', tagline: process.env.NEXT_PUBLIC_APP_TAGLINE || '海外营销素材工作台', storagePrefix: 'material-studio' };
