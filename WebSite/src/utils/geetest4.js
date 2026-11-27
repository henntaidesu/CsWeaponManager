// 极验 v4 验证码：由用户本人在页面上完成，返回 {lot_number, captcha_output, pass_token, gen_time, captcha_id}
const GT4_SCRIPT = 'https://static.geetest.com/v4/gt4.js'

let loading = null

const loadScript = () => {
  if (window.initGeetest4) return Promise.resolve()
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = GT4_SCRIPT
      script.onload = () => resolve()
      script.onerror = () => {
        loading = null
        reject(new Error('极验脚本加载失败，请检查网络'))
      }
      document.head.appendChild(script)
    })
  }
  return loading
}

export async function runGeetest4(captchaId) {
  await loadScript()
  return new Promise((resolve, reject) => {
    window.initGeetest4({ captchaId, product: 'bind', language: 'zho' }, (captchaObj) => {
      captchaObj
        .onReady(() => captchaObj.showCaptcha())
        .onSuccess(() => {
          const result = captchaObj.getValidate()
          captchaObj.destroy()
          if (result) resolve(result)
          else reject(new Error('验证结果为空，请重试'))
        })
        .onClose(() => {
          captchaObj.destroy()
          reject(new Error('已取消验证'))
        })
        .onError((err) => {
          captchaObj.destroy()
          reject(new Error(err?.msg || '验证出错，请重试'))
        })
    })
  })
}
