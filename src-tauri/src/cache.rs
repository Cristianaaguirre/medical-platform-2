use rusqlite::{params,Connection,OptionalExtension};
use windows_sys::Win32::{Foundation::LocalFree, Security::Cryptography::*};
use std::ptr::{null,null_mut};

fn protect(data:&[u8], scope:&str, encrypt:bool)->Result<Vec<u8>,String>{
    let blob=|b:&[u8]| CRYPT_INTEGER_BLOB{cbData:b.len() as u32,pbData:b.as_ptr() as *mut u8};
    let input=blob(data);
    let entropy=blob(scope.as_bytes());
    let mut result=blob(&[]);
    // DPAPI allocates the output. Copy it before releasing the Windows buffer.
    unsafe{
        let ok=if encrypt {
            CryptProtectData(&input,null(),&entropy,null(),null(),CRYPTPROTECT_UI_FORBIDDEN,&mut result)
        }else{
            CryptUnprotectData(&input,null_mut(),&entropy,null(),null(),CRYPTPROTECT_UI_FORBIDDEN,&mut result)
        };
        if ok==0{return Err("Windows no pudo proteger o abrir la copia local".into())}
        let bytes=std::slice::from_raw_parts(result.pbData,result.cbData as usize).to_vec();
        LocalFree(result.pbData.cast());
        Ok(bytes)
    }
}
fn init(c:&Connection)->Result<(),String>{
 c.execute_batch("CREATE TABLE IF NOT EXISTS cloud_cache(scope TEXT PRIMARY KEY, rev INTEGER NOT NULL, snapshot BLOB NOT NULL, queue BLOB NOT NULL)").map_err(|e|e.to_string())
}
fn write(c:&Connection,scope:&str,rev:i64,snapshot:Option<String>,queue:String)->Result<(),String>{
 init(c)?;
 let q=protect(queue.as_bytes(),&format!("{scope}/queue"),true)?;
 let s=snapshot.map(|v|protect(v.as_bytes(),&format!("{scope}/snapshot"),true)).transpose()?;
 let count=if rev==0{
 c.execute("INSERT OR IGNORE INTO cloud_cache VALUES(?1,1,?2,?3)",params![scope,s,q])
 }else{
 c.execute("UPDATE cloud_cache SET rev=rev+1,snapshot=coalesce(?2,snapshot),queue=?3 WHERE scope=?1 AND rev=?4",params![scope,s,q,rev])
 }.map_err(|e|e.to_string())?;
 if count!=1{return Err("La copia cambió en otra ventana. Cerrá la sesión duplicada y revisá los cambios.".into())}
 Ok(())
}
fn read(c:&Connection,scope:&str)->Result<Option<(i64,String,String)>,String>{
 init(c)?;
 let row:Option<(i64,Vec<u8>,Vec<u8>)>=c.query_row("SELECT rev,snapshot,queue FROM cloud_cache WHERE scope=?1",[scope],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?))).optional().map_err(|e|e.to_string())?;
 let decode=|b:&[u8],key:&str|String::from_utf8(protect(b,key,false)?).map_err(|_|"Copia inválida".to_string());
 match row{
 Some((v,s,q))=>Ok(Some((v,decode(&s,&format!("{scope}/snapshot"))?,decode(&q,&format!("{scope}/queue"))?))),
 None=>Ok(None)
 }
}
#[tauri::command]
pub fn cache_read(app:tauri::AppHandle,scope:String)->Result<Option<(i64,String,String)>,String>{
 read(&super::open_db(&app)?,&scope)
}
#[tauri::command]
pub fn cache_write(app:tauri::AppHandle,scope:String,rev:i64,snapshot:Option<String>,queue:String)->Result<(),String>{
 write(&super::open_db(&app)?,&scope,rev,snapshot,queue)
}
#[test]
fn cache_roundtrip(){
 let path=std::env::temp_dir().join(format!("gm12-test-{}-{}.db",std::process::id(),std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
 let c=Connection::open(&path).unwrap();
 write(&c,"one",0,Some("snapshot".into()),"draft".into()).unwrap();
 drop(c);
 let c=Connection::open(&path).unwrap();
 assert!(read(&c,"two").unwrap().is_none());
 assert!(write(&c,"one",0,None,"bad".into()).is_err());
 write(&c,"one",1,None,"pending".into()).unwrap();
 assert_eq!(read(&c,"one").unwrap().unwrap(),(2,"snapshot".into(),"pending".into()));
 let raw:Vec<u8>=c.query_row("select queue from cloud_cache",[],|r|r.get(0)).unwrap();
 assert!(!raw.windows(7).any(|b|b==b"pending"));
 assert!(protect(&raw,"two/queue",false).is_err());
 drop(c);
 std::fs::remove_file(path).unwrap();
}
