export const SAFE_CLS_INI = `[Srep]
Memory=512m
transfer_ReadBufSize=512k
transfer_WriteBufSize=512k
Threads=1

[Precomp]
Memory=256

[mtx]
Threads=1

[lollypop2]
Bufsize=512k
transfer_ReadBufSize=512k
transfer_WriteBufSize=512k
MaxThreadsUsage=25%
MaxMemoryUsage=512m

[magic]
Bufsize=512k
transfer_ReadBufSize=512k
transfer_WriteBufSize=512k
MaxThreadsUsage=25%
MaxMemoryUsage=512m

[magicl]
ldmfMaxMemoryUsage=512m
ldmfTempPath=C:\\
Bufsize=512k
transfer_ReadBufSize=512k
transfer_WriteBufSize=512k
MaxMemoryUsage=512m
MaxThreadsUsage=25%

[magic2]
Bufsize=512k
transfer_ReadBufSize=512k
transfer_WriteBufSize=512k
MaxThreadsUsage=25%
MaxMemoryUsage=512m

[magic2l]
Bufsize=512k
ldmfTempPath=C:\\
transfer_ReadBufSize=512k
transfer_WriteBufSize=512k
MaxThreadsUsage=25%
MaxMemoryUsage=512m
ldmfMaxMemoryUsage=512m
ldmfDeleteTmp=1
`;

export const SAFE_ARC_INI = `[External compressor:xt,xt4,xt8,xtcri,xtlz4]
header=0
unpackcmd=xtool.exe d:precomp:t1 - - <stdin> <stdout>

[External compressor:xt2p,xt2pr,xt2r,xt2rr,xt2png,xt2,xt2u,xt2uo,xt2fg,xt2fg1,xt2fgz,xtl]
header=0
unpackcmd=xtool.exe decode -t1 - - <stdin> <stdout>

[External compressor:xt3p,xt3pr,xt3r,xt3png,xt3zp,xt3,xt3u,xt3fg,xt3fg1,xt3fgz,xtl,xt3us,xt3bik,xt3bk2,xt3bg3]
header=0
unpackcmd=xtool.exe decode -t1 - - <stdin> <stdout>

[External compressor:xt3ue4,xt3ue5,xt3xor]
header=0
unpackcmd=xtool.exe decode -t1 - - <stdin> <stdout>

[External compressor:xt3dd]
header=0
unpackcmd=xtool.exe decode -t1 -dm10p - - <stdin> <stdout>

[External compressor:xt3azp,xt3azpp,xt3azrp,xt3aazrp,xt3aazp,xt3aap,xt3aapng]
header=0
unpackcmd=xtool.exe decode -t1 - - <stdin> <stdout>

[External compressor:xt3azrp]
header=0
unpackcmd=xtool.exe decode -t1 - - <stdin> <stdout>

[External compressor:srep]
header=0
unpackcmd=srep.exe -d - - <stdin> <stdout>

[External compressor:srep64]
header=0
unpackcmd=srep64.exe -d - - <stdin> <stdout>

[External compressor:precomp]
header=0
unpackcmd=precomp.exe -r - - <stdin> <stdout>

[External compressor:lolz,lolz64]
header=0
unpackcmd=lolz.exe -d - - <stdin> <stdout>

[External compressor:pzlib]
header=0
unpackcmd=pzlib.exe -d - - <stdin> <stdout>

[External compressor:facompress]
header=0
unpackcmd=facompress.exe -d - - <stdin> <stdout>

[External compressor:razor]
header=0
unpackcmd=razor.exe -d - - <stdin> <stdout>

[External compressor:rzs]
header=0
unpackcmd=rz.exe e -y $stdio$ <stdin> <stdout>
`;
