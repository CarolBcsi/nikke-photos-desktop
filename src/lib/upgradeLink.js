import { createContext } from 'react'

// 联动仅用于本次工具切换，独立升级草稿的等级不随之保存。
export const UpgradeLink = createContext(null)
