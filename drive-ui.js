(()=>{
const button=document.createElement('button');button.className='btn secondary';button.textContent='Meus arquivos';app.querySelector('header').append(button);
button.onclick=()=>{
 if(!user)return;const owner=user.id;
 openModal('Meus arquivos — Google Drive',`<div class="field"><label>Enviar PDF, JPG ou PNG (até 5 MB)</label><input id="gdFile" type="file" accept="application/pdf,image/jpeg,image/png"><button class="btn" id="gdUpload">Enviar arquivo</button></div><p id="gdStatus" role="status"></p><button class="mini" id="gdReconnect" hidden>Reconectar Google Drive</button><div id="gdList"></div><div class="formactions"><button class="btn ghost" id="cancel">Fechar</button></div>`,()=>{
 const msg=q('gdStatus'),list=q('gdList'),input=q('gdFile'),upload=q('gdUpload');
 const active=()=>msg.isConnected&&user?.id===owner;
 async function refresh(){try{const result=await driveRequest({action:'list'},owner);if(!active())return;list.replaceChildren();for(const f of result.files){const row=document.createElement('div');row.className='entry';const name=document.createElement('p');name.textContent=f.file_name+' · '+Math.ceil(f.size_bytes/1024)+' KB';row.append(name);const b=document.createElement('button');b.className='mini';b.textContent='Baixar';b.onclick=async()=>{b.disabled=true;try{const blob=await driveRequest({action:'download',file_id:f.id},owner);if(!active())return;const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=f.file_name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}catch(e){if(active())msg.textContent=e.message;}finally{b.disabled=false;}};row.append(b);list.append(row);}if(!result.files.length)list.textContent='Nenhum arquivo no Drive.';}catch(e){if(active())msg.textContent=e.message;}}
 upload.onclick=async()=>{const f=input.files[0];if(!f||!driveMime[f.type]||f.size>5*1024*1024){msg.textContent='Selecione PDF, JPG ou PNG de até 5 MB.';return;}upload.disabled=true;msg.textContent='Enviando…';try{await driveUpload(f,f.name,owner);if(!active())return;input.value='';msg.textContent='Arquivo enviado.';await refresh();}catch(e){if(active())msg.textContent=e.message;}finally{upload.disabled=false;}};
 const reconnect=q('gdReconnect');
 async function start(){
  const {data,error}=await client.functions.invoke('drive-oauth-start',{body:{}});
  if(error||!data?.authorization_url||!active())throw Error('Autorização indisponível. Confira sua sessão e a função drive-oauth-start.');
  const url=new URL(data.authorization_url);
  if(url.origin!=='https://accounts.google.com'||url.pathname!=='/o/oauth2/v2/auth'||url.searchParams.get('redirect_uri')!=='https://tiambzhpzdkgmfscjrij.supabase.co/functions/v1/drive-oauth-callback')throw Error('Endereço de autorização inesperado.');
  return url.href;
 }
 reconnect.onclick=async()=>{
  if(!confirm('Abrir o Google para autorizar a conta gataostudos@gmail.com? Após a confirmação, volte e clique em Recarregar anexos.'))return;
  const win=window.open('about:blank','_blank');
  if(win)win.opener=null;
  try{
   const url=await start();
   if(win&&!win.closed)win.location.replace(url);
   else{const link=document.createElement('a');link.href=url;link.target='_blank';link.rel='noopener noreferrer';link.textContent='Continuar no Google';link.style.color='#72d8ff';msg.replaceChildren(link);}
  }catch(e){win?.close();if(active())msg.textContent=e.message;}
 };
 driveRequest({action:'quota'},owner).then(()=>{if(active())reconnect.hidden=false;}).catch(e=>{
  if(active()&&e.status!==403&&e.status!==401){reconnect.hidden=false;msg.textContent='Não foi possível consultar o Drive. A reconexão exige a conta administradora.';}
 });
 refresh();
 });
};
})();
