/**
 * C# source for SeatDeck's voice player, compiled inside the sound helper (Windows PowerShell's Add-Type, part of
 * Windows). It plays SeatDeck's own .wav clips through the Windows waveOut API (winmm.dll), either on the default
 * playback device or on a playback device the user picked by name (Wave Link channels and other virtual devices
 * included). Clips play one at a time from a short queue; a clip that waited more than 5 s is skipped, since a late
 * callout is worse than none. Sound only: it opens no window and never touches the game or any other program.
 *
 * Written for the C# 5 compiler that ships with Windows (no string interpolation, no "?.").
 */
export const WINMM_PLAYER_CS = String.raw`
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

public static class SeatDeckVoice
{
	[StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
	struct WAVEOUTCAPS
	{
		public ushort wMid;
		public ushort wPid;
		public uint vDriverVersion;
		[MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string szPname;
		public uint dwFormats;
		public ushort wChannels;
		public ushort wReserved1;
		public uint dwSupport;
	}

	[StructLayout(LayoutKind.Sequential)]
	struct WAVEFORMATEX
	{
		public ushort wFormatTag;
		public ushort nChannels;
		public uint nSamplesPerSec;
		public uint nAvgBytesPerSec;
		public ushort nBlockAlign;
		public ushort wBitsPerSample;
		public ushort cbSize;
	}

	[StructLayout(LayoutKind.Sequential)]
	struct WAVEHDR
	{
		public IntPtr lpData;
		public uint dwBufferLength;
		public uint dwBytesRecorded;
		public IntPtr dwUser;
		public uint dwFlags;
		public uint dwLoops;
		public IntPtr lpNext;
		public IntPtr reserved;
	}

	[DllImport("winmm.dll")] static extern uint waveOutGetNumDevs();
	[DllImport("winmm.dll", CharSet = CharSet.Unicode, EntryPoint = "waveOutGetDevCapsW")] static extern uint waveOutGetDevCaps(UIntPtr id, ref WAVEOUTCAPS caps, uint size);
	[DllImport("winmm.dll")] static extern uint waveOutOpen(out IntPtr h, UIntPtr id, ref WAVEFORMATEX fmt, IntPtr cb, IntPtr inst, uint flags);
	[DllImport("winmm.dll")] static extern uint waveOutPrepareHeader(IntPtr h, IntPtr hdr, uint size);
	[DllImport("winmm.dll")] static extern uint waveOutUnprepareHeader(IntPtr h, IntPtr hdr, uint size);
	[DllImport("winmm.dll")] static extern uint waveOutWrite(IntPtr h, IntPtr hdr, uint size);
	[DllImport("winmm.dll")] static extern uint waveOutReset(IntPtr h);
	[DllImport("winmm.dll")] static extern uint waveOutClose(IntPtr h);

	const uint WAVE_MAPPER = 0xFFFFFFFF;
	const uint WAVE_MAPPED = 0x0004;
	const int WHDR_DONE = 1;

	class Job { public string File; public int Volume; public string Device; public DateTime At; }

	static readonly Queue<Job> queue = new Queue<Job>();
	static readonly object gate = new object();
	static Thread worker;
	public static string LastError = "";
	public static string LastDevice = "";

	/** Names of the playback devices, as Windows lists them (at most 31 characters each). */
	public static string[] Devices()
	{
		uint n = waveOutGetNumDevs();
		List<string> names = new List<string>();
		for (uint i = 0; i < n; i++)
		{
			WAVEOUTCAPS caps = new WAVEOUTCAPS();
			if (waveOutGetDevCaps(new UIntPtr(i), ref caps, (uint)Marshal.SizeOf(typeof(WAVEOUTCAPS))) == 0) names.Add(caps.szPname ?? "");
		}
		return names.ToArray();
	}

	/** The device list as a JSON array of strings. */
	public static string DevicesJson()
	{
		StringBuilder sb = new StringBuilder("[");
		string[] d = Devices();
		for (int i = 0; i < d.Length; i++)
		{
			if (i > 0) sb.Append(",");
			sb.Append("\"");
			foreach (char c in d[i])
			{
				if (c == '"' || c == '\\') sb.Append('\\').Append(c);
				else if (c < ' ') sb.Append(' ');
				else sb.Append(c);
			}
			sb.Append("\"");
		}
		return sb.Append("]").ToString();
	}

	/** Queues a clip. device: a name from Devices(), or "" for the Windows default. */
	public static void Say(string file, int volume, string device)
	{
		lock (gate)
		{
			while (queue.Count >= 4) queue.Dequeue();
			Job j = new Job();
			j.File = file; j.Volume = volume; j.Device = device ?? ""; j.At = DateTime.UtcNow;
			queue.Enqueue(j);
			if (worker == null)
			{
				worker = new Thread(Run);
				worker.IsBackground = true;
				worker.Start();
			}
			Monitor.Pulse(gate);
		}
	}

	static void Run()
	{
		while (true)
		{
			Job j;
			lock (gate)
			{
				while (queue.Count == 0) Monitor.Wait(gate);
				j = queue.Dequeue();
			}
			if ((DateTime.UtcNow - j.At).TotalSeconds > 5) continue;
			try { Play(j); }
			catch (Exception e) { LastError = e.Message; }
		}
	}

	static uint DeviceId(string name)
	{
		if (string.IsNullOrEmpty(name)) return WAVE_MAPPER;
		string[] d = Devices();
		for (int i = 0; i < d.Length; i++) if (string.Equals(d[i], name, StringComparison.OrdinalIgnoreCase)) return (uint)i;
		return WAVE_MAPPER; // the device is gone (unplugged, renamed): use the default
	}

	static void Play(Job j)
	{
		byte[] b = File.ReadAllBytes(j.File);
		if (b.Length < 44 || Encoding.ASCII.GetString(b, 0, 4) != "RIFF" || Encoding.ASCII.GetString(b, 8, 4) != "WAVE") throw new Exception("not a wav file");
		WAVEFORMATEX fmt = new WAVEFORMATEX();
		int pos = 12, dataAt = -1, dataLen = 0;
		bool haveFmt = false;
		while (pos + 8 <= b.Length)
		{
			string id = Encoding.ASCII.GetString(b, pos, 4);
			int len = BitConverter.ToInt32(b, pos + 4);
			if (id == "fmt ")
			{
				fmt.wFormatTag = BitConverter.ToUInt16(b, pos + 8);
				fmt.nChannels = BitConverter.ToUInt16(b, pos + 10);
				fmt.nSamplesPerSec = BitConverter.ToUInt32(b, pos + 12);
				fmt.nAvgBytesPerSec = BitConverter.ToUInt32(b, pos + 16);
				fmt.nBlockAlign = BitConverter.ToUInt16(b, pos + 20);
				fmt.wBitsPerSample = BitConverter.ToUInt16(b, pos + 22);
				fmt.cbSize = 0;
				haveFmt = true;
			}
			else if (id == "data")
			{
				dataAt = pos + 8;
				dataLen = Math.Min(len, b.Length - dataAt);
				break;
			}
			pos += 8 + len + (len % 2);
		}
		if (!haveFmt || dataAt < 0 || fmt.wFormatTag != 1) throw new Exception("unsupported wav format");
		if (fmt.wBitsPerSample == 16 && j.Volume < 100)
		{
			double k = Math.Max(0, j.Volume) / 100.0;
			for (int i = dataAt; i + 1 < dataAt + dataLen; i += 2)
			{
				short s = BitConverter.ToInt16(b, i);
				short v = (short)Math.Round(s * k);
				b[i] = (byte)(v & 0xFF);
				b[i + 1] = (byte)((v >> 8) & 0xFF);
			}
		}

		uint dev = DeviceId(j.Device);
		LastDevice = dev == WAVE_MAPPER ? "default" : j.Device;
		IntPtr h;
		uint r = waveOutOpen(out h, new UIntPtr(dev), ref fmt, IntPtr.Zero, IntPtr.Zero, dev == WAVE_MAPPER ? 0 : WAVE_MAPPED);
		if (r != 0 && dev != WAVE_MAPPER)
		{
			LastDevice = "default (" + j.Device + " refused it)";
			r = waveOutOpen(out h, new UIntPtr(WAVE_MAPPER), ref fmt, IntPtr.Zero, IntPtr.Zero, 0);
		}
		if (r != 0) throw new Exception("waveOutOpen error " + r);

		IntPtr data = Marshal.AllocHGlobal(dataLen);
		int hdrSize = Marshal.SizeOf(typeof(WAVEHDR));
		IntPtr hdr = Marshal.AllocHGlobal(hdrSize);
		try
		{
			Marshal.Copy(b, dataAt, data, dataLen);
			WAVEHDR wh = new WAVEHDR();
			wh.lpData = data;
			wh.dwBufferLength = (uint)dataLen;
			Marshal.StructureToPtr(wh, hdr, false);
			if (waveOutPrepareHeader(h, hdr, (uint)hdrSize) != 0) throw new Exception("waveOutPrepareHeader failed");
			if (waveOutWrite(h, hdr, (uint)hdrSize) != 0) throw new Exception("waveOutWrite failed");
			int flagsAt = Marshal.OffsetOf(typeof(WAVEHDR), "dwFlags").ToInt32();
			int ms = fmt.nAvgBytesPerSec > 0 ? (int)(1000L * dataLen / fmt.nAvgBytesPerSec) : 5000;
			DateTime end = DateTime.UtcNow.AddMilliseconds(ms + 2000);
			while ((Marshal.ReadInt32(hdr, flagsAt) & WHDR_DONE) == 0 && DateTime.UtcNow < end) Thread.Sleep(15);
			waveOutReset(h);
			waveOutUnprepareHeader(h, hdr, (uint)hdrSize);
		}
		finally
		{
			waveOutClose(h);
			Marshal.FreeHGlobal(hdr);
			Marshal.FreeHGlobal(data);
		}
	}
}
`;
