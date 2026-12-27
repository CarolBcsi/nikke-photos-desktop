export const zoomOptions=[80,90,100,110,125,150]
const key='nikke-ui-zoom'
export function getZoom(){
  const n=Number(localStorage.getItem(key))
  return zoomOptions.includes(n)?n:100
}
export function setZoom(value){
  localStorage.setItem(key,String(value))
  window.nikkeDesktop?.setUiZoom(value)
  window.dispatchEvent(new Event('ui-zoom'))
}
export function subscribeZoom(listener){
  window.addEventListener('ui-zoom',listener)
  return ()=>window.removeEventListener('ui-zoom',listener)
}
export function initZoom(){
  if (!window.nikkeDesktop?.setUiZoom) return
  window.nikkeDesktop.setUiZoom(getZoom())
  function shift(step){
    const index=zoomOptions.indexOf(getZoom())+step
    if(zoomOptions[index]) setZoom(zoomOptions[index])
  }
  window.addEventListener('wheel',e=>{
    if(!e.ctrlKey||!e.deltaY)return
    e.preventDefault()
    shift(-Math.sign(e.deltaY))
  },{passive:false})
  window.nikkeDesktop.onUiZoomStep(step=>step===0?setZoom(100):shift(step))
}
