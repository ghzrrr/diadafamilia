import Fastify from 'fastify';
import cors from '@fastify/cors';
import pg from 'pg';

const fastify = Fastify({ logger: false });
const { Pool } = pg;

const pool = new Pool({
  user: 'postgres',
  password: 'senai',
  host: 'localhost',
  port: 5432,
  database: 'familia'
});

await fastify.register(cors, { origin: '*' });

fastify.post('/formularios', async (request, reply) => {
  const { titulo, questoes } = request.body;
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    
    const formRes = await client.query(
      'INSERT INTO formulario (titulo) VALUES ($1) RETURNING id',
      [titulo]
    );
    
    const formularioId = formRes.rows[0].id;

    for (const q of questoes) {
      await client.query(
        'INSERT INTO questoes (formulario_id, enunciado, opcao_a, opcao_b, opcao_c, opcao_d, resposta_correta, peso) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
        [formularioId, q.enunciado, q.opcao_a, q.opcao_b, q.opcao_c, q.opcao_d, q.resposta_correta, q.peso]
      );
    }

    await client.query('COMMIT');
    return reply.code(201).send({ id: formularioId });
  } catch (error) {
    await client.query('ROLLBACK');
    return reply.code(500).send({ erro: 'Erro ao criar formulario' });
  } finally {
    client.release();
  }
});

fastify.get('/formularios', async (request, reply) => {
  const client = await pool.connect();
  try {
    const { rows } = await client.query('SELECT id, titulo FROM formulario');
    return reply.send(rows);
  } catch (error) {
    return reply.code(500).send({ erro: 'Erro ao buscar formularios' });
  } finally {
    client.release();
  }
});

fastify.get('/formularios/:id/questoes', async (request, reply) => {
  const { id } = request.params;
  const client = await pool.connect();
  try {
    const { rows } = await client.query(
      'SELECT id, enunciado, opcao_a, opcao_b, opcao_c, opcao_d, peso FROM questoes WHERE formulario_id = $1',
      [id]
    );
    return reply.send(rows);
  } catch (error) {
    return reply.code(500).send({ erro: 'Erro ao buscar questoes' });
  } finally {
    client.release();
  }
});

fastify.post('/resultados', async (request, reply) => {
  const { formulario_id, nome_usuario, respostas } = request.body;
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const { rows: gabarito } = await client.query(
      'SELECT id, resposta_correta, peso FROM questoes WHERE formulario_id = $1',
      [formulario_id]
    );

    let notaFinal = 0;

    for (const respostaUser of respostas) {
      const questao = gabarito.find(q => q.id === respostaUser.questao_id);
      if (questao && questao.resposta_correta === respostaUser.alternativa) {
        notaFinal += Number(questao.peso);
      }
    }

    const insertResult = await client.query(
      'INSERT INTO resultado (formulario_id, nome_usuario, nota) VALUES ($1, $2, $3) RETURNING id, nota',
      [formulario_id, nome_usuario, notaFinal]
    );

    await client.query('COMMIT');
    return reply.code(201).send(insertResult.rows[0]);
  } catch (error) {
    await client.query('ROLLBACK');
    return reply.code(500).send({ erro: 'Erro ao processar resultado' });
  } finally {
    client.release();
  }
});

fastify.get('/formularios/:id/ranking', async (request, reply) => {
  const { id } = request.params;
  const client = await pool.connect();
  try {
    const { rows } = await client.query(
      'SELECT nome_usuario, nota FROM resultado WHERE formulario_id = $1 ORDER BY nota DESC LIMIT 10',
      [id]
    );
    return reply.send(rows);
  } catch (error) {
    return reply.code(500).send({ erro: 'Erro ao buscar ranking' });
  } finally {
    client.release();
  }
});

const start = async () => {
  try {
    await fastify.listen({ port: 3000 });
  } catch (err) {
    process.exit(1);
  }
};

start();