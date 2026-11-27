import { apiUrls } from '@/config/api.js'

// C5GAME 在售页各分类的配置。Spider 已把每个分类的行归一化成同一套字段：
//   公共: id, market_name, market_hash_name, icon_url, exterior_name, weapon_float, sticker, pendant, status_text, time_text
//   各分类在 columns 里声明自己的价格列，reprice.fields 声明改价弹窗里可编辑的列
export const C5_TABS = [
  {
    value: 'sale',
    label: '出售',
    icon: '💰',
    list: apiUrls.c5gameSellList,
    columns: [
      { key: 'price', label: '售价', money: true },
      { key: 'quantity', label: '数量' }
    ],
    reprice: { url: apiUrls.c5gameChangePrice, title: '修改售价', fields: [{ key: 'price', label: '售价' }] },
    actions: [{ key: 'off', label: '下架', type: 'danger', url: apiUrls.c5gameOffShelf, confirm: '下架' }]
  },
  {
    value: 'lease',
    label: '出租',
    icon: '🏷️',
    list: apiUrls.c5gameLeaseList,
    columns: [
      { key: 'rent_price', label: '短租日租金', money: true },
      { key: 'permanent_rent_price', label: '长租日租金', money: true },
      { key: 'deposit', label: '押金', money: true },
      { key: 'max_days', label: '最长租期', suffix: '天' }
    ],
    actions: [{ key: 'off', label: '下架', type: 'danger', url: apiUrls.c5gameLeaseOff, confirm: '下架' }]
  },
  {
    value: 'haggle',
    label: '还价',
    icon: '🤝',
    list: apiUrls.c5gameBargainList,
    columns: [
      { key: 'price', label: '原价', money: true },
      { key: 'haggle_price', label: '还价', money: true },
      { key: 'buyer_name', label: '买家' },
      { key: 'expire_text', label: '过期时间' }
    ],
    actions: [
      { key: 'accept', label: '接受', type: 'success', url: apiUrls.c5gameAcceptBargain, confirm: '接受还价' },
      { key: 'reject', label: '拒绝', type: 'danger', url: apiUrls.c5gameRejectBargain, confirm: '拒绝还价' }
    ]
  },
  {
    value: 'purchase',
    label: '求购',
    icon: '🛒',
    list: apiUrls.c5gamePurchaseList,
    columns: [
      { key: 'price', label: '求购价', money: true },
      { key: 'quantity', label: '数量' },
      { key: 'done_quantity', label: '已购' },
      { key: 'time_text', label: '发布时间' }
    ],
    actions: [{ key: 'cancel', label: '取消', type: 'danger', url: apiUrls.c5gameCancelPurchase, confirm: '取消求购' }]
  }
]
