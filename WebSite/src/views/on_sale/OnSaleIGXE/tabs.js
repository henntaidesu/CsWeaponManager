import { apiUrls } from '@/config/api.js'

// IGXE 在售页各分类的配置。Spider 已把每个分类的行归一化成同一套字段：
//   公共: id, market_name, market_hash_name, icon_url, exterior_name, weapon_float, sticker, pendant, status_text, time_text
//   各分类在 columns 里声明自己的价格列，editFields 声明改价弹窗里可编辑的列
export const IGXE_TABS = [
  {
    value: 'sale',
    label: '出售',
    icon: '💰',
    list: apiUrls.igxeSellList,
    columns: [
      { key: 'price', label: '售价', money: true },
      { key: 'fee_money', label: '手续费', money: true }
    ],
    reprice: { url: apiUrls.igxeChangePrice, title: '修改售价', fields: [{ key: 'price', label: '售价' }] },
    actions: [{ key: 'off', label: '下架', type: 'danger', url: apiUrls.igxeOffShelf, confirm: '下架' }]
  },
  {
    value: 'lease',
    label: '出租',
    icon: '🏷️',
    list: apiUrls.igxeLeaseList,
    columns: [
      { key: 'rent_price', label: '日租金', money: true },
      { key: 'deposit', label: '押金', money: true },
      { key: 'max_days', label: '最长租期', suffix: '天' }
    ],
    reprice: {
      url: apiUrls.igxeChangeLeasePrice,
      title: '修改租金',
      fields: [
        { key: 'rent_price', label: '日租金' },
        { key: 'deposit', label: '押金' },
        { key: 'max_days', label: '最长租期(天)', integer: true }
      ]
    },
    actions: [{ key: 'off', label: '下架', type: 'danger', url: apiUrls.igxeLeaseOff, confirm: '下架' }]
  },
  {
    value: 'rented_out',
    label: '已租出',
    icon: '📤',
    list: apiUrls.igxeRentedOutList,
    columns: [
      { key: 'rent_price', label: '日租金', money: true },
      { key: 'deposit', label: '押金', money: true },
      { key: 'rent_days', label: '租期', suffix: '天' },
      { key: 'time_text', label: '到期时间' }
    ],
    actions: []
  },
  {
    // IGXE 的「过户」：已租出未归还的饰品按不高于押金的价格转售
    value: 'resale',
    label: '过户',
    icon: '🔁',
    list: apiUrls.igxeResaleList,
    columns: [
      { key: 'price', label: '售价', money: true },
      { key: 'deposit', label: '押金', money: true },
      { key: 'time_text', label: '时间' }
    ],
    reprice: { url: apiUrls.igxeChangeResalePrice, title: '修改过户售价', fields: [{ key: 'price', label: '售价' }] },
    actions: [{ key: 'off', label: '下架', type: 'danger', url: apiUrls.igxeResaleOff, confirm: '下架过户' }]
  },
  {
    value: 'haggle',
    label: '还价',
    icon: '🤝',
    list: apiUrls.igxeHaggleList,
    columns: [
      { key: 'price', label: '原价', money: true },
      { key: 'haggle_price', label: '还价', money: true },
      { key: 'time_text', label: '时间' }
    ],
    actions: [
      { key: 'accept', label: '接受', type: 'success', url: apiUrls.igxeAcceptHaggle, confirm: '接受还价' },
      { key: 'reject', label: '拒绝', type: 'danger', url: apiUrls.igxeRejectHaggle, confirm: '拒绝还价' }
    ]
  },
  {
    value: 'purchase',
    label: '求购',
    icon: '🛒',
    list: apiUrls.igxePurchaseList,
    columns: [
      { key: 'price', label: '求购价', money: true },
      { key: 'quantity', label: '数量' },
      { key: 'done_quantity', label: '已购' },
      { key: 'time_text', label: '发布时间' }
    ],
    reprice: { url: apiUrls.igxeChangePurchasePrice, title: '修改求购价', fields: [{ key: 'price', label: '求购价' }] },
    actions: [{ key: 'cancel', label: '取消', type: 'danger', url: apiUrls.igxeCancelPurchase, confirm: '取消求购' }]
  }
]
