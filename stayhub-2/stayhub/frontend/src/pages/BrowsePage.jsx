import { useEffect, useRef, useState } from "react";
import { api } from "../services/api";
import { useDebouncedValue } from "../hooks/useDebouncedValue";
import PropertyCard from "../components/PropertyCard";
import SearchFilters from "../components/SearchFilters";
import Pagination from "../components/Pagination";
const CATEGORIES = ["Beach", "Farm", "Lake", "Arctic", "Trending"];
export default function BrowsePage() {
  const [values,setValues]=useState(()=>{try{return JSON.parse(sessionStorage.getItem("stayhub-search"))||{q:"",category:"",maxPrice:"",sort:"recommended"}}catch{return {q:"",category:"",maxPrice:"",sort:"recommended"}}});
  const [page,setPage]=useState(()=>Number(sessionStorage.getItem("stayhub-page"))||1),[result,setResult]=useState(null),[error,setError]=useState(""),[loading,setLoading]=useState(true);
  const q=useDebouncedValue(values.q,400), maxPrice=useDebouncedValue(values.maxPrice,400);
  const filterKey=JSON.stringify([q,values.category,maxPrice,values.sort]);
  const previousFilterKey=useRef(filterKey);
  useEffect(()=>{if(previousFilterKey.current!==filterKey){previousFilterKey.current=filterKey;setPage(1)}},[filterKey]);
  useEffect(()=>{sessionStorage.setItem("stayhub-search",JSON.stringify(values))},[values]);
  useEffect(()=>{sessionStorage.setItem("stayhub-page",String(page))},[page]);
  useEffect(()=>{
    const controller=new AbortController(); setLoading(true);
    const params=new URLSearchParams();
    if(q)params.set("q",q);
    if(values.category)params.set("category",values.category);
    if(maxPrice)params.set("maxPrice",maxPrice);
    if(values.sort)params.set("sort",values.sort);
    params.set("page",String(page));params.set("limit","12");
    api(`/listings?${params}`,{signal:controller.signal}).then(data=>{
      setResult(data);setError("");performance.mark("api-data-received");
    }).catch(e=>{if(e.name!=="AbortError")setError(e.message)}).finally(()=>{if(!controller.signal.aborted)setLoading(false)});
    return ()=>controller.abort();
  },[q,values.category,maxPrice,values.sort,page]);
  useEffect(()=>{if(result)requestAnimationFrame(()=>requestAnimationFrame(()=>performance.mark("cards-rendered")))},[result]);
  const update=(key,value)=>{if(key==="submit"){setPage(1);return;}setValues(v=>({...v,[key]:value}));};
  return <><section className="hero"><div className="hero-copy"><span className="eyebrow">A little escape goes a long way</span><h1>Find your <em>somewhere.</em></h1><p>Thoughtful stays for the stories you'll tell later.</p></div><div className="hero-orb">✳</div></section><SearchFilters values={values} onChange={update} categories={CATEGORIES}/><section className="results-heading"><div><span className="eyebrow">CURATED FOR YOUR NEXT GETAWAY</span><h2>Places to stay</h2></div>{result&&<span className="result-count">{result.total} stays</span>}</section>{error&&<p className="error-message" role="alert">{error}</p>}{loading&&!result?<p className="loading">Finding lovely places…</p>:<><div className="property-grid">{result?.items.map(item=><PropertyCard key={item._id} listing={item}/>)}</div>{result?.items.length===0&&<div className="empty-state"><h3>No stays found</h3><p>Try another destination or loosen your filters.</p></div>}<Pagination page={result?.page||1} totalPages={result?.totalPages||1} onPage={setPage}/></>}</>;
}
