const paths={
people:'M15 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2 M12 7a4 4 0 1 1-8 0a4 4 0 1 1 8 0 M16 4q6 3 0 7 M18 15q4 1 4 6',
edit:'M13 5H5a2 2 0 0 0-2 2v12q0 2 2 2h12q2 0 2-2v-7M9 15l1-4 9-9 3 3-9 9zM16 5l3 3',
chart:'M4 20V9m8 11V4m8 16v-7',grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
scan:'M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5m-1-3h20M8 9h8M8 15h8',
moon:'M20 15A9 9 0 0 1 9 3a9.2 9.2 0 1 0 11 12Z',sun:'M17 12a5 5 0 1 1-10 0a5 5 0 0 1 10 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l1 1m14 14 1 1M4 20l1-1M19 5l1-1',
more:'M4 12h.5m7.5 0h.5m7.5 0h.5',down:'M6 9l6 6 6-6',search:'M17 10a7 7 0 1 1-14 0a7 7 0 0 1 14 0m-2 5 6 6',star:'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z',reset:'M4 10a8.5 8.5 0 1 1 1 7 M4 4v6h6',plus:'M12 5v14M5 12h14',check:'M4 12l5 5L20 6',close:'M6 6l12 12M18 6 6 18',arrow:'M5 12h14m-6-6 6 6-6 6',bolt:'M13 2 4 14h7l-1 8 10-13h-8z',cube:'M12 2l9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10',book:'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
spark:'M10 3q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9M19 2v6m-3-3h6'
}

export default function UiIcon({name}) {return <svg className="ui-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={name==="more"?3.5:1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]}/></svg>}
