export default function LoadingScreen({ message = 'Loading...' }: { message?: string }) {
  return (
    <div className="h-full min-h-[50vh] w-full flex flex-col items-center justify-center gap-4 bg-bg-luxury text-white">
      <div className="w-10 h-10 rounded-full border-2 border-white/10 border-t-primary animate-spin" />
      <p className="text-sm text-white/60">{message}</p>
    </div>
  );
}
