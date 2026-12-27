import {useEffect,useRef,useState} from 'react'
import {AFFIX_TIER_VALUES,FUNCTION_LABELS} from '../data/affixTiers.js'
import {BUILTIN_CHARACTERS} from '../lib/roster.js'
import {getCurrentProfile,loadStore,saveStore,subscribeProfiles} from '../lib/profileStore.js'
import {COLLECTION_SLOTS,collectionPatch,rowFunction,rowHasValue,mergedEquipment} from '../lib/collectionReview.js'
import CharacterAvatar from './CharacterAvatar.jsx'
import ConfirmDialog from './ConfirmDialog.jsx'
import ScreenshotViewer from './ScreenshotViewer.jsx'
import '../styles/collectionReview.css'
function LevelCell({item,oldLevel,disabled,label,onChange}){
 if(!item||item.status==='pending')return <td>—</td>
 if(!['overload','non_overload'].includes(item.classification))return <td>{item.classification==='unequipped'?'未装备':'—'}</td>
 const missing=item.level==null&&!item.levelEdited
 return <td className={missing?'collection-unreadable':undefined}>
  <select aria-label={label+'强化等级'} disabled={disabled} value={item.level??''} onChange={e=>onChange(e.target.value===''?null:Number(e.target.value))}>
   <option value="">{missing?'未识别':'保留原值'}</option>
   {[0,1,2,3,4,5].map(level=><option key={level} value={level}>+{level}</option>)}
  </select>
  <small className="collection-retained-value">{item.level==null?'保留':'原值'}：{oldLevel==null?'未填':'+'+oldLevel}</small>
 </td>
}
const byCode=new Map(BUILTIN_CHARACTERS.map(c=>[c.nameCode,c]))
const label={non_overload:'非T10装备',unequipped:'未装备',unearned:'未获得效果',manual:'空词条'}
const rowText=r=>(r.name||r.functionType)&&!Number.isFinite(r.value)&&!r.suggestedEmpty&&r.status!=='empty'?`${r.name||FUNCTION_LABELS[r.functionType]||'词条'} · 数值未识别（不可写入）`:r.status==='empty'?label[r.reason]||'空词条':r.status==='ok'?`${r.name||FUNCTION_LABELS[r.functionType]} ${Number(r.value).toFixed(2)}%`:r.suggestedEmpty?'疑似空词条 · 需核对':r.name||r.functionType?`${r.name||FUNCTION_LABELS[r.functionType]||'名称未识别'} ${Number.isFinite(r.value)?Number(r.value).toFixed(2)+'%':'（数值未识别）'} · 需核对`:({equipment_unknown:'装备弹窗未确认',engine_error:'识别引擎失败'})[r.reason]||'未识别，需核对'
const flagLabels={NAME_LOW_CONFIDENCE:'名称候选相近',VALUE_LOW_CONFIDENCE:'数值证据不足',NAME_VALUE_CONFLICT:'名称与数值存在冲突',TIER_STYLE_MISMATCH:'档位与文字样式不一致',ROI_CLIPPED:'识别区域不完整',ROW1_EMPTY_SUSPECT:'首条疑似空值，需要核对'}
const storedLineText=line=>line?`${FUNCTION_LABELS[line.functionType]||'未知词条'} ${Number.isFinite(line.value)?line.value.toFixed(2)+'%':'数值未录入'}`:'空词条'

export default function CollectionResults({status,records,visibleRecords,bridge,onStatus}){
 const active=!!status?.active
 const [selected,setSelected]=useState([]),[edit,setEdit]=useState(null),[working,setWorking]=useState(false),[error,setError]=useState(''),[note,setNote]=useState('')
 const [preview,setPreview]=useState(null),[plan,setPlan]=useState(null),[profile,setProfile]=useState(()=>getCurrentProfile())
 const [largeImage,setLargeImage]=useState(null)
 const seq=useRef(0),searchSeq=useRef(0)
 const hoverTimer=useRef(null)
 const stored=loadStore()
 useEffect(()=>subscribeProfiles(()=>setProfile(getCurrentProfile())),[])
 useEffect(()=>{setSelected(records.filter(c=>c.status==='complete').map(c=>c.nameCode));setEdit(null);setPreview(null);setLargeImage(null);setError('');setNote('');setPlan(null);seq.current++;searchSeq.current++},[status?.runId,active])
 async function request(command,args){setWorking(true);setError('');try{const v=await bridge.request(command,args);onStatus(v);return v}catch(e){setError(e.message);return null}finally{setWorking(false)}}
 function cancelHover(){clearTimeout(hoverTimer.current)}
 useEffect(()=>cancelHover,[status?.runId,active,status?.reviewReleasedAt])
 function closePreview(){cancelHover();seq.current++;setPreview(null)}
 function hoverRow(c,slot,title){
  cancelHover()
  if(!preview?.pinned)hoverTimer.current=setTimeout(()=>showImage(c,slot,title),90)
 }
 async function showImage(c,slot,title,pin=false){
  cancelHover()
  if(preview?.pinned&&!pin)return
  const id=slot==='search'?c.searchEvidence?.imageId:c.equipment?.[slot]?.imageId
  if(preview?.nameCode===c.nameCode&&preview.slot===slot&&preview.id===id&&!preview.error){
   if(pin)setPreview(v=>({...v,pinned:!v.pinned}))
   return
  }
  const token=++seq.current
  const item=c.equipment?.[slot]
  const view=slot==='search'?'search':item?.view==='detail'||item?.classification==='unequipped'?'detail':'popup'
  const next={nameCode:c.nameCode,slot,id,title:`${c.name} · ${title}`,pinned:pin,view}
  if(!id){setPreview({...next,pinned:false,error:'此部位没有保存截图。'});return}
  setPreview({...next,loading:true})
  try{
   const v=await bridge.screenshots('read',{id})
   if(token!==seq.current)return
   setPreview(prev=>({...prev,loading:false,image:v.image,pinned:prev.pinned&&v.available,error:v.available?null:'截图已按之前的设置清理，无法恢复。新采集截图会保留至核对结束。'}))
  }catch(e){if(token===seq.current)setPreview({...next,pinned:false,error:e.message})}
 }
 async function openSearchImage(character){
  const token=++searchSeq.current
  setError('')
  try{
   const result=await bridge.screenshots('read',{id:character.searchEvidence.imageId})
   if(token!==searchSeq.current)return
   if(result.available)setLargeImage({image:result.image,title:character.name+' · 搜索结果',label:'搜索结果完整截图'})
   else setError(character.name+' 的搜索截图已清理。')
  }catch(e){if(token===searchSeq.current)setError(e.message)}
 }
 function beginEdit(c,slot,position,row){const type=rowFunction(row);setEdit({nameCode:c.nameCode,slot,position,type:row?.status==='empty'||row?.suggestedEmpty?'__empty':type?type:'__skip',value:row?.value??''})}
 function toggleCandidate(c,slot,row){return request('collectionEditRow',{runId:status.runId,nameCode:c.nameCode,slot,position:row.position,row:{status:row.adoptedFrom?'undoAdopt':'adopt'}})}
 async function commitEdit(){
  const row=edit.type==='__empty'?{status:'empty'}:edit.type==='__skip'?{status:'unreadable'}:{status:'ok',functionType:edit.type,value:edit.value===''?null:Number(edit.value)}
  const v=await request('collectionEditRow',{runId:status.runId,nameCode:edit.nameCode,slot:edit.slot,position:edit.position,row});if(v){setEdit(null);setNote('词条修改已保存到采集草稿。')}
 }
 function prepareWrite(){
  setError('');try{const store=loadStore(),patch=collectionPatch(store.characters,status.draft,selected)
  if(!patch.nameCodes.length){setError('没有可写入的已完成角色，请先选择角色并核对词条。');return}
  setPlan({...patch,runId:status.runId,profileId:store.profileId,profileName:store.name,before:JSON.stringify(store.characters)})
  }catch(e){setError(`尚未写入档案：${e.message}。请先核对或修改对应词条。`)}
 }
 async function confirmWrite(){
  setWorking(true);setError('');const pending=plan;setPlan(null)
  try{
   const store=loadStore();if(store.profileId!==pending.profileId||pending.runId!==status.runId)throw Error('当前档案或采集任务已变化，请重新核对后写入。')
   if(JSON.stringify(store.characters)!==pending.before)throw Error('档案内容刚刚发生变化，请重新生成写入确认。')
   saveStore({...store,characters:pending.characters})
   setNote(`已写入「${pending.profileName}」：${pending.nameCodes.length} 名角色。`)
   try{const v=await bridge.request('collectionArchiveReceipt',{runId:status.runId,profileId:pending.profileId,profileName:pending.profileName,nameCodes:pending.nameCodes});onStatus(v)}catch(e){setNote(`已写入「${pending.profileName}」，但本轮记录清空失败，请保留界面核对：${e.message}`)}
  }catch(e){setError(e.message)}finally{setWorking(false)}
 }
 const writeButton=<button className="collection-primary" disabled={active||working||!selected.length||!!edit} onClick={prepareWrite}>确认写入所选角色（{selected.length}）</button>
 return <>
  <p className="collection-session-note">写入档案成功后会清空本轮全部采集记录并返回角色选择。需要保留草稿时请先导出。已写入的档案不会清除。</p>
  {error&&<p role="alert" className="maa-error">{error}</p>}{note&&<p role="status">{note}</p>}
  <div className="collection-archive-bar"><div><strong>写入本地档案：{profile.name}</strong><p>更新所选角色的装备词条和强化等级。未识别的强化等级保留原值。不进行核对也可保存至档案内。有完整名称和有效数值的待核对候选会直接写入；缺少名称或数值的项保留档案原值，明确空词条写为空。合并后的同件装备仍需无重复词条。</p></div><div className="maa-actions"><button disabled={active||working||!records.some(c=>c.status==='complete')} onClick={()=>setSelected(records.filter(c=>c.status==='complete').map(c=>c.nameCode))}>选择全部已完成角色</button>{writeButton}</div></div>
  <div className="collection-review-layout"><div>
   {visibleRecords.map(c=><article className="collection-result" key={c.nameCode}><header><CharacterAvatar path={byCode.get(c.nameCode)?.avatar} alt=""/><h3>{c.name}</h3><span className="collection-tag" data-state={c.status}>{({complete:'已完成',skipped:'已跳过',recognizing:'后台识别',collecting:'截图中'})[c.status]||'未完成'}</span>{c.status==='complete'&&<label className="collection-write-check"><input type="checkbox" aria-label={`写入 ${c.name}`} checked={selected.includes(c.nameCode)} disabled={active||working} onChange={()=>setSelected(v=>v.includes(c.nameCode)?v.filter(code=>code!==c.nameCode):[...v,c.nameCode])}/>写入此角色</label>}</header>
    {c.timing&&<details className="collection-timing"><summary>采集 {c.timing.seconds.toFixed(1)} 秒 · 截图 {c.timing.frames} 帧 · 重试 {c.timing.retries} 次</summary>
      页面等待 {c.timing.waitSeconds.toFixed(2)} 秒 · PNG 编码 {c.timing.pngSeconds.toFixed(2)} 秒
      {c.timing.ocrSeconds!=null&&<> · 后台 OCR {c.timing.ocrSeconds.toFixed(2)} 秒（与采集并行）</>}
    </details>}
    {c.status==='skipped'?<div><p>{c.reason}</p>{c.searchEvidence?.searchTerm&&<p>搜索词 {c.searchEvidence.searchTerm}{c.searchEvidence.clientSize&&` · ${c.searchEvidence.clientSize.join('×')}`}</p>}{c.searchEvidence?.imageId&&<button onMouseEnter={()=>hoverRow(c,'search','搜索结果')} onMouseLeave={cancelHover} onFocus={()=>hoverRow(c,'search','搜索结果')} onBlur={cancelHover} onClick={()=>openSearchImage(c)} aria-label={`查看 ${c.name} 当时的搜索截图`}>查看当时截图</button>}</div>:<div className="maa-result-scroll"><table><thead><tr><th>部位</th><th>强化等级</th><th>词条1</th><th>词条2</th><th>词条3</th></tr></thead><tbody>{COLLECTION_SLOTS.map(([slot,title],slotIndex)=>{
     const current=preview?.nameCode===c.nameCode&&preview.slot===slot
     const pinned=current&&preview.pinned
     return <tr key={slot} data-preview={current||undefined} onMouseEnter={()=>hoverRow(c,slot,title)} onMouseLeave={cancelHover}>
      <th scope="row"><button className="collection-image-button" aria-label={`查看 ${c.name} ${title}截图`} aria-pressed={!!pinned}
       title={pinned?'取消固定截图':'固定此部位截图'} onFocus={e=>{if(e.target.matches(':focus-visible'))showImage(c,slot,title)}}
       onClick={()=>showImage(c,slot,title,true)}>{title}<span aria-hidden="true">▧</span></button></th>
    <LevelCell item={c.equipment?.[slot]} oldLevel={stored.characters[c.nameCode]?.equipmentMeta?.[slotIndex]?.level}
     label={c.name+' '+title} disabled={active||working} onChange={level=>request('collectionEditLevel',{runId:status.runId,nameCode:c.nameCode,slot,level})}/>
    {[1,2,3].map(position=>{
     const merged=mergedEquipment(stored.characters[c.nameCode],c,slot,slotIndex),retained=merged.rows[position-1],row=c.equipment?.[slot]?.rows?.find(r=>r.position===position),editing=edit?.nameCode===c.nameCode&&edit.slot===slot&&edit.position===position
     return <td key={position} className={row?.status==='unreadable'?'collection-unreadable':undefined}>{editing?<div className="collection-row-editor"><select aria-label="修改词条类型" value={edit.type} onChange={e=>setEdit({...edit,type:e.target.value,value:''})}><option value="__skip">未识别，保留原值</option><option value="__empty">明确空词条</option>{Object.entries(FUNCTION_LABELS).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>{!edit.type.startsWith('__')&&<select aria-label="修改词条数值" value={edit.value} onChange={e=>setEdit({...edit,value:e.target.value})}><option value="">请选择档位 / 数值</option>{AFFIX_TIER_VALUES[edit.type]?.map((v,i)=><option key={v} value={v}>第{i+1}档 · {v.toFixed(2)}%</option>)}</select>}<div><button disabled={working} onClick={commitEdit}>保存修改</button><button disabled={working} onClick={()=>setEdit(null)}>取消</button></div></div>:<button className="collection-edit-cell" disabled={active||working||!row} aria-label={`修改 ${c.name} ${title} 第${position}条`} title={row?.needsConfirm?(row.flags||[]).map(f=>flagLabels[f]||f).join('；')||'候选需核对，点击修改':'点击修改词条'} onClick={()=>beginEdit(c,slot,position,row)}>{row?rowText(row):c.equipment?.[slot]?.status==='pending'?'等待后台识别':'尚未读取'}{row?.adoptedFrom?" · 已确认":row?.manual?<small> · 已修改</small>:null}</button>}{!editing&&(retained.candidate||row?.adoptedFrom)&&<small className="collection-retained-value">{row.adoptedFrom?"词条已确认，点击下方可撤销。":"不进行核对也可保存至档案内。"}</small>}{!editing&&!retained.changed&&<small className="collection-retained-value">不写入 · 档案保留：{storedLineText(retained.line)}</small>}{!editing&&(row?.adoptedFrom||row?.suggested&&rowHasValue(row))&&<button className="collection-adopt-candidate" aria-pressed={!!row.adoptedFrom} disabled={active||working} onClick={()=>toggleCandidate(c,slot,row)} aria-label={`${row.adoptedFrom?"撤销采用":"采用"} ${c.name} ${title} 第${position}条候选`}>{row.adoptedFrom?"✓ 已采用":"采用候选"}</button>}</td>
    })}</tr>})}</tbody></table></div>}
   </article>)}
  </div><aside className="collection-review-preview" aria-label="装备截图核对"><header><strong>{preview?.title||'装备截图'}</strong>{preview?.pinned&&<button className="collection-unpin" title="取消固定截图" onClick={()=>setPreview(v=>({...v,pinned:false}))}>已固定</button>}{preview&&<button aria-label="关闭装备截图" onClick={closePreview}>×</button>}</header>{!preview?<p>悬停任意装备行可预览截图。点击部位固定，再次点击取消固定。</p>:preview.loading?<p>正在读取截图…</p>:preview.error?<p>{preview.error}</p>:<><div className="collection-popup-crop" data-view={preview.view} data-slot={preview.slot}><img src={preview.image} alt={`${preview.title} 当时装备截图`}/></div><button className="collection-open-image" onClick={()=>setLargeImage({image:preview.image,title:preview.title})}>查看完整截图</button></>}</aside></div>
  <div className="collection-review-footer">
   <strong>写入本地档案：{profile.name}</strong>
   <p>核对完成后，点击「确认写入所选角色」保存到档案。清理截图会保留草稿，不会写入档案。</p>
   {error&&<p className="maa-error">{error}</p>}
   <div className="maa-actions">
    <button disabled={active||working||!status?.runId||!!status.reviewReleasedAt} onClick={async()=>{const v=await request('collectionReviewDone',{runId:status.runId});if(v){closePreview();setNote('已结束截图核对，并按设置执行清理。')}}}>结束核对并清理结果截图</button>
    {writeButton}
   </div>
  </div>
  {status?.archiveReceipts?.length>0&&<p>最近写入：{status.archiveReceipts.at(-1).profileName} · {new Date(status.archiveReceipts.at(-1).savedAt).toLocaleString()}</p>}
  {largeImage&&<ScreenshotViewer image={largeImage.image} title={largeImage.title} label={largeImage.label} onClose={()=>setLargeImage(null)}/>}
  {plan&&<ConfirmDialog title="写入装备词条" confirmText="写入档案" onClose={()=>setPlan(null)} onConfirm={confirmWrite} message={<><p>将更新「{plan.profileName}」中 {plan.nameCodes.length} 名角色的装备词条和强化等级：</p><p>{plan.nameCodes.map(code=>byCode.get(code)?.nameCn).join('、')}</p><p>{plan.writtenRows} 条有值词条（其中 {plan.candidateRows} 条为未核对候选，不进行核对也可保存至档案内），{plan.emptyRows} 条明确空词条；{plan.preservedRows} 条缺少完整名称或数值、疑似空词条或未读取，保留档案原值。</p><p>写入 {plan.writtenLevels} 件装备的强化等级，未识别或选择保留的等级不变。角色等级、技能及其他角色资料保持不变。写入成功后清空本轮全部采集记录（含尚未确认的候选和未选择写入的角色），返回准备采集。需要继续核对请取消；需要保留本轮草稿请先导出。</p></>}/>}
 </>
}
