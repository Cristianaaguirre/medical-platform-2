import {createClient} from '@supabase/supabase-js'
import project from './project.json'

export const db=createClient(project.url,project.key,{auth:{persistSession:false,detectSessionInUrl:false}})
