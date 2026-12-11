// 进程启动时先核对配置。不把错误抛给 Next：它的生产服务器不会因此退出，只会让每个请求回 500，
// 所以在这里写出原因、自己以退出码 1 结束，交给进程管理器或部署流程去发现。
// 用到 process 的代码全部写在 NEXT_RUNTIME 守卫的花括号里面：Next 把本文件也按 Edge 运行时编译一份，
// 那一份的检查器只按语法位置认这个守卫，写在外面（包括提前 return 之后）每次构建都会报告警
export const register = async () => {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { getEnv } = await import('./server/env')
    try {
      getEnv()
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      // 等 stderr 写出去再退出（接在管道上时紧跟着 exit 会截断输出），并设时限兜底。
      // 返回的 Promise 永不落定：register() 不会在退出之前放行请求
      return new Promise<never>(() => {
        const exit = () => process.exit(1)
        setTimeout(exit, 1000)
        process.stderr.write(`${message}\n`, exit)
      })
    }
  }
}
