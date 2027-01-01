import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

export const API_URL = (process.env.EXPO_PUBLIC_API_URL || (Platform.OS === 'android' ? 'http://10.0.2.2:3000' : 'http://localhost:3000')).replace(/\/$/,'');
const TOKEN_KEY = 'campus-love-session';
let token = null;
export async function restoreSession() { token = await SecureStore.getItemAsync(TOKEN_KEY); }
export async function saveSession(value) {
  token = value;
  if (value) await SecureStore.setItemAsync(TOKEN_KEY,value);
  else await SecureStore.deleteItemAsync(TOKEN_KEY);
}
export async function api(route, method='GET', data) {
  const response = await fetch(API_URL+'/api'+route,{
    method, credentials:'omit',
    headers:{...(data ? {'Content-Type':'application/json'} : {}), ...(token ? {Authorization:'Bearer '+token} : {})},
    ...(data ? {body:JSON.stringify(data)} : {})
  });
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.error || 'Request failed.'), {status:response.status});
  return result;
}
export const mediaSource = uri => ({uri:API_URL+uri,headers:token ? {Authorization:'Bearer '+token} : {}});
